"""Create temporary native-window inputs from the same synthetic protocol fixtures."""
from pathlib import Path
import json
import sys

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root/"device/tests"))
# The protocol test package consumes a positional probe argument on import.
# No program is invoked here.
sys.argv = [sys.argv[0], "unused"]
import buttons
import receivers
from probe import fixture, mutate


def one_change(command, group, edits):
    """Expect one setting, its matching readback and one save in a local replay."""
    data = fixture("rate")
    after = fixture()
    mutate(after, group, edits)
    data["writes"][0] = dict(expect=command, reply=[command[:5]],
                             replies={group:after["replies"][group]})
    return data


def lights_off():
    data = fixture()
    mutate(data, "led_logo", {4:0xf0, 5:0, 6:0, 7:0, 8:0, 12:0})
    return data

out = root/".build/replay/fixtures"
out.mkdir(exist_ok=True,parents=True)
for name,data in {
    "dpi":one_change("51 31 00 00 08 00 ff 00 00","dpi_xy",{4:8,6:8}),
    "snap":one_change("51 31 06 00 01","settings",{16:1}),
    "angle":one_change("51 31 0b 00 01 00","settings",{18:1}),
    "low":one_change("51 37 00 00 02 00 14","battery",{6:20}),
    "off":lights_off(),
    "bindings":buttons.bindings(buttons.SWAPPED),
    "receiver":receivers.wireless(),
    "omni":receivers.omni((0x1a68,3)),
    "unpaired":receivers.omni((0x1492,3))
}.items():
    (out/(name+".json")).write_text(json.dumps(data,separators=(",",":")))
