"""Run local cached speech synthesis with kernel-enforced denial of networking."""
import ctypes as C
import errno
import os
import runpy
import sys

sc = C.CDLL("libseccomp.so.2")
sc.seccomp_init.restype = C.c_void_p
sc.seccomp_init.argtypes = [C.c_uint32]
sc.seccomp_syscall_resolve_name.argtypes = [C.c_char_p]
sc.seccomp_rule_add.argtypes = [C.c_void_p, C.c_uint32, C.c_int, C.c_uint]
sc.seccomp_load.argtypes = [C.c_void_p]
sc.seccomp_release.argtypes = [C.c_void_p]
ctx = sc.seccomp_init(0x7fff0000)
assert ctx
for name in (b"socket", b"socketcall", b"connect", b"sendto", b"sendmsg", b"sendmmsg", b"io_uring_setup", b"io_uring_enter"):
    syscall = sc.seccomp_syscall_resolve_name(name)
    if syscall >= 0:
        assert sc.seccomp_rule_add(ctx, 0x00050000 | errno.EPERM, syscall, 0) == 0
assert sc.seccomp_load(ctx) == 0
sc.seccomp_release(ctx)
import socket
for family in (socket.AF_INET, socket.AF_INET6):
    try:
        socket.socket(family)
    except PermissionError:
        pass
    else:
        raise RuntimeError("Network isolation is not active")
print("Verified kernel-denied network sockets (IPv4 and IPv6), inherited by children.", flush=True)
import onnxruntime
onnxruntime.disable_telemetry_events()
sys.argv.pop(0)
runpy.run_path(sys.argv[0], run_name="__main__")
