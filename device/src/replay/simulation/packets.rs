//! Interpret the controller's virtual USB output, not UI changes. The parent
//! transaction must still query the changed bank and check every protected value.
use super::{number, Fault, Mouse};
use crate::buttons;
use squire_core::hex;

impl crate::replay::Replay {
    // Only the readback index is documented by Squire. Change that byte on
    // the virtual device itself without inventing a hardware command.
    pub(crate) fn simulate_debounce(&self, ms: u8) -> Result<(), &'static str> {
        let index = ms.checked_sub(4).ok_or("invalid")? / 4;
        let mut mouse = self.simulated.as_ref().ok_or("transport")?.borrow_mut();
        match mouse.fault {
            Some(Fault::Reject) => return Err("rejected"),
            Some(Fault::Disconnect) => mouse.disconnected = true,
            Some(Fault::Mismatch) => return Err("readback"),
            _ => (),
        }
        mouse.update("settings", 14, &[index]).ok_or("transport")
    }
}

impl Mouse {
    fn read(&self, name: &str) -> Option<Vec<u8>> {
        let [frame] = self.replies.get(name)?.as_slice() else {
            return None;
        };
        hex::parse(frame)
    }

    fn update(&mut self, name: &str, offset: usize, bytes: &[u8]) -> Option<()> {
        let mut frame = self.read(name)?;
        frame
            .get_mut(offset..offset + bytes.len())?
            .copy_from_slice(bytes);
        self.replies.insert(name.into(), vec![hex::format(&frame)]);
        Some(())
    }

    pub(in crate::replay) fn respond(
        &mut self,
        data: &[u8],
        query: Option<&str>,
    ) -> Result<Vec<u8>, String> {
        if let Some(name) = query {
            return Ok(self.read(name).unwrap_or_default());
        }
        if data.len() != 65 || data[0] != 0 {
            return Err("invalid synthetic report".into());
        }
        match self.fault {
            Some(Fault::Reject) => return Ok(vec![0xff, 0xaa]),
            Some(Fault::Disconnect) => self.disconnected = true,
            Some(Fault::Mismatch) => return Ok(data[1..].to_vec()),
            Some(Fault::SaveTimeout) if data[1..3] == [0x50, 3] => return Ok(Vec::new()),
            _ => (),
        }
        self.write(&data[1..])
            .ok_or("unhandled AP simulation report")?;
        Ok(data[1..].to_vec())
    }

    fn write(&mut self, command: &[u8]) -> Option<()> {
        match command {
            [0x50, 3, rest @ ..] if zeros(rest) => Some(()),
            [0x50, 2, id, rest @ ..] if zeros(rest) => {
                let old = number(&self.replies)?;
                let bank = self.other_profiles.remove(&id.checked_add(1)?)?;
                self.other_profiles
                    .insert(old, std::mem::replace(&mut self.replies, bank));
                Some(())
            }
            [0x51, 0x21, 0, 0, lo, hi, a, b, rest @ ..] if zeros(rest) => {
                let offset = buttons::simulated_slot(
                    u16::from_le_bytes([*lo, *hi]),
                    u16::from_le_bytes([*a, *b]),
                )?;
                self.update("buttons", 4 + 2 * offset, &[*a, *b])
            }
            [0x51, 0x31, n @ 0..=3, 0, lo, hi, r, g, b, rest @ ..] if zeros(rest) => {
                let slot = usize::from(*n);
                self.update("dpi_xy", 4 + 4 * slot, &[*lo, *hi, *lo, *hi])?;
                self.update("dpi_colors", 4 + 3 * slot, &[*r, *g, *b])
            }
            [0x51, 0x31, 4, 0, rate @ 0..=3, rest @ ..] if zeros(rest) => {
                self.update("settings", 12, &[*rate])
            }
            [0x51, 0x31, 6, 0, on @ 0..=1, rest @ ..] if zeros(rest) => {
                self.update("settings", 16, &[*on])
            }
            [0x51, 0x31, 9, 0, stage @ 1..=4, rest @ ..] if zeros(rest) => {
                self.update("profile", 11, &[*stage])
            }
            [0x51, 0x31, 0x0b, 0, lo, hi, rest @ ..] if zeros(rest) => {
                self.update("settings", 18, &[*lo, *hi])
            }
            [0x51, 0x37, 0, 0, idle, 0, low, rest @ ..] if zeros(rest) => {
                self.update("battery", 5, &[*idle, *low])
            }
            [0x51, 0x28, 0, 0, mode @ (0..=2 | 4 | 6), level @ 0..=100, r, g, b, rest @ ..]
                if zeros(rest) =>
            {
                self.update("led_logo", 4, &[*mode, *level, *r, *g, *b])
            }
            _ => None,
        }
    }
}

fn zeros(rest: &[u8]) -> bool {
    rest.iter().all(|&n| n == 0)
}
