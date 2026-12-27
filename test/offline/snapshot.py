"""One fixed synthetic input. Run from the private fixture root, never the project."""
import os
import stat
import sys


def identity(info):
    return (info.st_dev, info.st_ino, info.st_nlink, info.st_size,
            info.st_ctime_ns, info.st_mtime_ns)


def snapshot(expected):
    # The driver supplies the approved bytes independently of the project.
    # No enumeration, manifest, file names or status flags supplied by the worker.
    flags = os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK
    project = os.open("project", flags | os.O_DIRECTORY)
    try:
        folder = os.fstat(project)
        before = os.stat("index.html", dir_fd=project, follow_symlinks=False)
        if (not stat.S_ISREG(before.st_mode) or before.st_nlink != 1
                or before.st_size != len(expected) or before.st_dev != folder.st_dev):
            raise ValueError
        fd = os.open("index.html", flags, dir_fd=project)
        try:
            if identity(os.fstat(fd)) != identity(before):
                raise ValueError
            data = os.read(fd, len(expected) + 1)
            if data != expected or identity(os.fstat(fd)) != identity(before):
                raise ValueError
            if identity(os.stat("index.html", dir_fd=project, follow_symlinks=False)) != identity(before):
                raise ValueError
            if identity(os.stat("project", follow_symlinks=False)) != identity(folder):
                raise ValueError
            return data
        finally:
            os.close(fd)
    finally:
        os.close(project)


if __name__ == "__main__":
    try:
        approved = sys.stdin.buffer.read(1025)
        if not 0 < len(approved) <= 1024:
            raise ValueError
        sys.stdout.buffer.write(snapshot(approved))
    except (OSError, ValueError, AttributeError, NotImplementedError):
        sys.exit("Synthetic project input refused")
