#!/bin/bash
# 2-ci mərhələ — user namespace daxilində «root» (host-da 880000). Image yalnız-oxudur; job-un yaza
# bildiyi rootfs hər başlanğıcda SIFIRDAN qurulan overlay-dir (/data/root), yəni əvvəlki job-un
# `sudo apt-get install`-u, /tmp-si və dəyişdiyi sistem faylları növbəti job-a keçmir.
set -euo pipefail
mode="${1:-run}"
new=/data/root/merged

rm -rf /data/root /data/tmp
mkdir -p /data/root/{upper,work,merged} /data/{docker,work,tools} /state/{runner,control}
install -d -m 1777 /data/tmp
chown 1001:1001 /data/work /data/tools /state/runner

mount -t overlay overlay -o userxattr,lowerdir=/rootfs,upperdir=/data/root/upper,workdir=/data/root/work "$new"
mount --rbind /proc "$new/proc"
mount --rbind /sys "$new/sys"
mount --rbind /dev "$new/dev"
mount -t tmpfs -o mode=755,size=256m tmpfs "$new/run"
mkdir -p "$new/run/lock" "$new/run/sshd" "$new/run/ems-ci"
chmod 1777 "$new/run/lock"   # Ubuntu-dakı kimi: testlər `flock` fayllarını adi istifadəçi ilə açır
# Alətlər nüvə sayını buradan oxuyur (glibc, Python os.cpu_count) — runner-ə ayrılan say görünsün, host-unku yox.
echo "0-$((${EMS_CI_CPUS:-1} - 1))" > "$new/run/ems-ci/cpu_online"
mount --bind "$new/run/ems-ci/cpu_online" "$new/sys/devices/system/cpu/online"
bind() { mkdir -p "$new$2"; mount --bind "$1" "$new$2"; }
bind /data/tmp /tmp
bind /data/docker /var/lib/docker
bind /data/work /home/runner/work
bind /data/tools /opt/hostedtoolcache
bind /state/runner /home/runner/actions-runner
bind /state/control /run/ems-ci/control
bind /data /run/ems-ci/data   # yalnız disk büdcəsini ölçmək üçün
# dockerd --rootless rootlesskit API-sini tələb edir; `--port-driver=none` olduğundan o, çölə port aça bilmir.
bind "$ROOTLESSKIT_STATE_DIR" "$ROOTLESSKIT_STATE_DIR"
cp --remove-destination /etc/resolv.conf "$new/etc/resolv.conf"
printf '127.0.0.1 localhost\n127.0.1.1 %s\n' "$(hostname)" > "$new/etc/hosts"
hostname > "$new/etc/hostname"

mkdir -p "$new/.old"
cd "$new"
pivot_root . .old
cd /
umount -l /.old
rmdir /.old
exec /opt/ems-ci/supervisor.sh "$mode"
