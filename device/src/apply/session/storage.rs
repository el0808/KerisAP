//! Lock and atomically replace only an existing private simulation file.
//! All reads go through the opened descriptor. Reject a replaced path, links,
//! oversized inputs and concurrent updates rather than overwriting another file.
use std::fs::{self, File, Metadata, OpenOptions};
use std::io::{Read, Write};
use std::os::unix::fs::{MetadataExt, OpenOptionsExt};
use std::path::Path;

const MAX_BYTES: u64 = 256 * 1024;

pub(super) struct Store<'a> {
    path: &'a Path,
    input: File,
}

impl<'a> Store<'a> {
    pub fn open(name: &'a str) -> Result<(Self, Vec<u8>), &'static str> {
        let path = Path::new(name);
        let info = regular(path)?;
        let input = OpenOptions::new()
            .read(true)
            .write(true)
            .open(path)
            .map_err(|_| "transport")?;
        input.try_lock().map_err(|_| "busy")?;
        let store = Store { path, input };
        store.same_file(info)?;
        let mut bytes = Vec::new();
        (&store.input)
            .take(MAX_BYTES + 1)
            .read_to_end(&mut bytes)
            .map_err(|_| "transport")?;
        if bytes.len() as u64 > MAX_BYTES {
            return Err("invalid");
        }
        Ok((store, bytes))
    }

    fn same_file(&self, info: Metadata) -> Result<(), &'static str> {
        let current = self.input.metadata().map_err(|_| "transport")?;
        if current.dev() != info.dev() || current.ino() != info.ino() {
            return Err("staleRevision");
        }
        Ok(())
    }

    pub fn replace(&self, bytes: &[u8]) -> Result<(), &'static str> {
        if bytes.len() as u64 > MAX_BYTES {
            return Err("invalid");
        }
        let next = self
            .path
            .with_file_name(format!(".keris-ap-{}.tmp", std::process::id()));
        let mut output = OpenOptions::new()
            .write(true)
            .create_new(true)
            .mode(0o600)
            .open(&next)
            .map_err(|_| "transport")?;
        let result = (|| {
            output
                .write_all(bytes)
                .and_then(|()| output.sync_all())
                .map_err(|_| "transport")?;
            self.same_file(regular(self.path)?)?;
            fs::rename(&next, self.path).map_err(|_| "transport")
        })();
        if result.is_err() {
            let _ = fs::remove_file(next);
        }
        result
    }
}

fn regular(path: &Path) -> Result<Metadata, &'static str> {
    let info = path.symlink_metadata().map_err(|_| "disconnected")?;
    if !info.is_file() || info.nlink() != 1 || info.len() > MAX_BYTES {
        return Err("invalid");
    }
    Ok(info)
}
