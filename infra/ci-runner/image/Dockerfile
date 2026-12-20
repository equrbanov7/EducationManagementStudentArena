# ═══════════════════════════════════════════════════════════════════════════
# EMS Arena — CI runner image-i (Ubuntu 24.04; hədəf x86_64, lokal sınaq üçün arm64)
# ═══════════════════════════════════════════════════════════════════════════
# İki qat: (1) xarici — kiçik, host root-a məxsus, yalnız-oxu; yalnız şəbəkə süzgəcini və user namespace-i qurur;
# (2) /rootfs — job mühiti. Oradakı faylların sahibi host UID 880000-dir: namespace daxilində «root»,
# host üçün heç bir hüququ olmayan UID. Versiya qaldıranda SHA-256-ları da yeniləyin.
FROM ubuntu:24.04@sha256:b70dd3c4c01054b2d52f59986b17a9b070612a0a8eee1bc8a8dde885bd120e18 AS base
ARG TARGETARCH
ARG RUNNER_VERSION=2.339.1
ARG RUNNER_SHA256_amd64=54f810059f43463d2caf9d57fec2fc04fab8f57fd207c6d77be57ff7f07ba11f
ARG RUNNER_SHA256_arm64=e281e58381a03c67a5f4387b0323ac57c879e24872a46e14570b1ef0690f49d0
ARG NODE_VERSION=24.24.0
ARG NODE_SHA256_amd64=e18f625c59096773a08eabc889e41a9b44a265478ca3ad36441b66f8216dde17
ARG NODE_SHA256_arm64=1d72b6c0f94bed300f455af7a57c373b1b899cf6768c51176b336a200db5de31
ARG GH_VERSION=2.108.0
ARG GH_SHA256_amd64=76a64c047e63e296c7dc193ec56918dd852b6da8f1dbeeab5e60eb1faed01b7f
ARG GH_SHA256_arm64=dc79baf37de1cd59e48ea51176ab2e2f86822da14fc1f7aec7a9c5f6792843ac
ARG SHELLCHECK_VERSION=0.11.0
ARG SHELLCHECK_SHA256_amd64=8c3be12b05d5c177a04c29e3c78ce89ac86f1595681cab149b65b97c4e227198
ARG SHELLCHECK_SHA256_arm64=12b331c1d2db6b9eb13cfca64306b1b157a86eb69db83023e261eaa7e7c14588
# Docker: GitHub-hosted runner-də CI-nin yaşıl keçdiyi versiyalar (2026-12-20). Açar SHA-256 ilə pin-lənib.
ARG DOCKER_VERSION=5:29.4.2-2~ubuntu.24.04~noble
ARG CONTAINERD_VERSION=2.4.2-4~ubuntu.24.04~noble
ARG BUILDX_VERSION=0.39.1-1~ubuntu.24.04~noble
ARG COMPOSE_VERSION=5.7.2-1~ubuntu.24.04~noble
ARG DOCKER_KEY_SHA256=1500c1f56fa9e26b9b8f42452a553675796ade0807cdce11975eb98170b3a570

SHELL ["/bin/bash", "-euo", "pipefail", "-c"]
ENV DEBIAN_FRONTEND=noninteractive

# Workflow addımlarının ubuntu-latest-dən gözlədiyi alətlər + testlərin `which` ilə axtardıqları
# (node, nginx, sshd, shellcheck, msgfmt, openssl, gpg, pg_dump, tesseract …): biri olmasa test SƏSSİZ ötürülərdi.
RUN printf '#!/bin/sh\nexit 101\n' > /usr/sbin/policy-rc.d && chmod +x /usr/sbin/policy-rc.d \
  && apt-get update -qq \
  && apt-get install -y -qq --no-install-recommends \
       acl build-essential bzip2 ca-certificates curl dnsutils file gettext git gnupg iproute2 iptables \
       iputils-ping jq kmod less libicu74 libpq-dev libssl3t64 locales lsb-release netcat-openbsd nftables nginx \
       openssh-client openssh-server openssl patchelf pigz pkg-config postgresql-client-16 procps psmisc python-is-python3 \
       python3 python3-dev python3-pip python3-venv python3-yaml rsync sqlite3 sudo \
       tesseract-ocr tesseract-ocr-aze tesseract-ocr-eng time tree tzdata unzip wget xz-utils zip zstd \
       fonts-freefont-ttf fonts-ipafont-gothic fonts-liberation fonts-noto-color-emoji fonts-tlwg-loma-otf \
       fonts-unifont fonts-wqy-zenhei libasound2t64 libatk-bridge2.0-0t64 libatk1.0-0t64 libatspi2.0-0t64 \
       libcairo2 libcups2t64 libdbus-1-3 libdrm2 libfontconfig1 libfreetype6 libgbm1 libglib2.0-0t64 libnspr4 \
       libnss3 libpango-1.0-0 libx11-6 libxcb1 libxcomposite1 libxdamage1 libxext6 libxfixes3 libxkbcommon0 \
       libxrandr2 xfonts-cyrillic xfonts-scalable xvfb \
  && sed -i 's/^# *\(en_US.UTF-8\)/\1/' /etc/locale.gen && locale-gen >/dev/null

RUN curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc \
  && echo "${DOCKER_KEY_SHA256}  /etc/apt/keyrings/docker.asc" | sha256sum -c - \
  && echo "deb [arch=${TARGETARCH} signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu noble stable" \
       > /etc/apt/sources.list.d/docker.list \
  && apt-get update -qq \
  && apt-get install -y -qq --no-install-recommends \
       "docker-ce=${DOCKER_VERSION}" "docker-ce-cli=${DOCKER_VERSION}" "docker-ce-rootless-extras=${DOCKER_VERSION}" \
       "containerd.io=${CONTAINERD_VERSION}" "docker-buildx-plugin=${BUILDX_VERSION}" "docker-compose-plugin=${COMPOSE_VERSION}" \
  && rm -rf /var/lib/apt/lists/* /var/cache/apt/archives/*

RUN v="NODE_SHA256_${TARGETARCH}"; a="${TARGETARCH/amd64/x64}" \
  && curl -fsSL -o /tmp/node.tar.xz "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-${a}.tar.xz" \
  && echo "${!v}  /tmp/node.tar.xz" | sha256sum -c - \
  && tar -xJf /tmp/node.tar.xz -C /usr/local --strip-components=1 --no-same-owner \
       --exclude='*/CHANGELOG.md' --exclude='*/LICENSE' --exclude='*/README.md' && rm /tmp/node.tar.xz

# apt-dəki 0.9 yeni qaydaları fərqli tətbiq edir — GitHub-hosted runner-dəki versiya ilə eyni olsun.
RUN v="SHELLCHECK_SHA256_${TARGETARCH}"; a="${TARGETARCH/amd64/x86_64}"; a="${a/arm64/aarch64}" \
  && curl -fsSL -o /tmp/sc.txz "https://github.com/koalaman/shellcheck/releases/download/v${SHELLCHECK_VERSION}/shellcheck-v${SHELLCHECK_VERSION}.linux.${a}.tar.xz" \
  && echo "${!v}  /tmp/sc.txz" | sha256sum -c - \
  && tar -xJf /tmp/sc.txz -C /usr/local/bin --strip-components=1 --no-same-owner "shellcheck-v${SHELLCHECK_VERSION}/shellcheck" && rm /tmp/sc.txz

RUN v="GH_SHA256_${TARGETARCH}" \
  && curl -fsSL -o /tmp/gh.deb "https://github.com/cli/cli/releases/download/v${GH_VERSION}/gh_${GH_VERSION}_linux_${TARGETARCH}.deb" \
  && echo "${!v}  /tmp/gh.deb" | sha256sum -c - && dpkg -i /tmp/gh.deb >/dev/null && rm /tmp/gh.deb

RUN v="RUNNER_SHA256_${TARGETARCH}"; a="${TARGETARCH/amd64/x64}" \
  && mkdir -p /opt/actions-runner \
  && curl -fsSL -o /tmp/runner.tgz "https://github.com/actions/runner/releases/download/v${RUNNER_VERSION}/actions-runner-linux-${a}-${RUNNER_VERSION}.tar.gz" \
  && echo "${!v}  /tmp/runner.tgz" | sha256sum -c - \
  && tar -xzf /tmp/runner.tgz -C /opt/actions-runner --no-same-owner && rm /tmp/runner.tgz \
  && echo "${RUNNER_VERSION}" > /opt/actions-runner/.image-version

# İstifadəçi/yollar hosted runner ilə eynidir (runner:1001, /home/runner, /opt/hostedtoolcache):
# keşlənmiş venv-lərdə bu mütləq yollar yazılıb.
RUN userdel -r ubuntu 2>/dev/null || true; \
     groupadd -g 1001 runner && useradd -m -u 1001 -g 1001 -s /bin/bash -G docker,adm runner \
  && echo 'runner ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/runner && chmod 0440 /etc/sudoers.d/runner \
  && mkdir -p /run/sshd /opt/hostedtoolcache /var/lib/docker /home/runner/actions-runner /home/runner/work


# ── Xarici qat: kiçik, etibarlı, host root-a məxsus, yalnız-oxu. Job yalnız /rootfs-in overlay surətini görür.
FROM ubuntu:24.04@sha256:b70dd3c4c01054b2d52f59986b17a9b070612a0a8eee1bc8a8dde885bd120e18
RUN apt-get update -qq \
  && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends \
       iproute2 libcap2-bin nftables slirp4netns tini uidmap >/dev/null \
  && chmod 0755 /usr/bin/newuidmap /usr/bin/newgidmap \
  && setcap cap_setuid+ep /usr/bin/newuidmap && setcap cap_setgid+ep /usr/bin/newgidmap \
  && groupadd -g 880000 emsci && useradd -M -u 880000 -g 880000 -d /nonexistent -s /usr/sbin/nologin emsci \
  && echo 'emsci:880001:65535' > /etc/subuid && echo 'emsci:880001:65535' > /etc/subgid \
  && install -d -o 880000 -g 880000 /data /state \
  && rm -rf /var/lib/apt/lists/*
COPY --from=base /usr/bin/rootlesskit /usr/bin/rootlesskit
COPY --from=base --chown=880000:880000 / /rootfs/
RUN chown -R 881001:881001 /rootfs/home/runner
COPY --chmod=0755 entrypoint.sh namespace.sh /opt/ems-ci/
COPY --chmod=0755 --chown=880000:880000 supervisor.sh job-started.sh selftest.sh runc-sysfs-ro.sh /rootfs/opt/ems-ci/
COPY --chown=880000:880000 daemon.json /rootfs/etc/docker/daemon.json
LABEL az.edu.wcu.ems.role=ci-runner
ENTRYPOINT ["/opt/ems-ci/entrypoint.sh"]
