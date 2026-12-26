"""Diagnostic only. macOS sandbox policy inspection, no file or network probes."""
import ctypes
import os
import sys

check = ctypes.CDLL('/usr/lib/libsandbox.dylib').sandbox_check
check.argtypes = [ctypes.c_int, ctypes.c_char_p, ctypes.c_int]
pid = int(sys.argv[1])
if pid <= 1:
    raise RuntimeError('invalid pid')

def denied(operation, path=None):
    args = (operation.encode(), int(path is not None), os.fsencode(path or ''))
    if check(os.getpid(), *args) != 0 or check(pid, *args) != 1:
        raise RuntimeError('unverified denial for ' + operation)

for path in sys.argv[2:]:
    if not os.path.exists(path):
        raise RuntimeError('missing canary')
    denied('file-read-data', path)
    denied('file-write-data', path)
denied('network-outbound')
denied('process-fork')
print('verified')
