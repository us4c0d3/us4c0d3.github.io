---
type: Kubernetes
title: "kubeadm 설치 실습 2편: containerd 설치와 systemd cgroup 설정"
description: "IPv4 포워딩을 켜고 containerd 2.4.3과 runc, CNI 플러그인을 설치했다. systemd cgroup 설정 후 서비스가 active로 돌아왔다."
date: 2026-12-08 10:32 +0900
status: stable
tags: [kubeadm, kubernetes, containerd, runc, cni, ubuntu]
---

> 이 시리즈의 호스트명과 접속 주소는 예시 값이다. 명령을 실행할 때는 실습 환경에 맞게 바꿔야 한다.

[1편](/posts/kubeadm-01-ubuntu/)에서 Ubuntu VM의 호스트명과 네트워크 상태를 확인하고 필수 패키지를 준비했다. 이번에는 IPv4 포워딩을 설정한 뒤 containerd, runc, CNI plugins를 설치했다. containerd와 runc의 버전을 확인한 후 config.toml을 생성하고 systemd cgroup 설정을 적용했다. 재시작 후 containerd 서비스가 active 상태인 것까지 확인했다.

설치는 Kubernetes 컨테이너 런타임 문서에서 연결되는 [containerd 공식 getting-started.md](https://github.com/containerd/containerd/blob/main/docs/getting-started.md)의 **Option 1: From the official binaries** 순서로 진행했다.[^containerd-guide][^kubernetes-runtime]

## 1. IPv4 포워딩 설정

Pod의 트래픽을 노드가 전달할 수 있도록 IPv4 포워딩을 활성화했다. `/etc/sysctl.d/k8s.conf`에 설정을 저장하고 현재 커널에 적용했다.

```bash
cat <<EOF_CONFIG | sudo tee /etc/sysctl.d/k8s.conf
net.ipv4.ip_forward = 1
EOF_CONFIG

sudo sysctl --system
```

10:32에 IPv4 포워딩 설정을 다시 조회했다.

```bash
sysctl net.ipv4.ip_forward
```

```text
net.ipv4.ip_forward = 1
```

## 2. containerd 설치 및 서비스 등록

containerd는 컨테이너 이미지를 관리하고 컨테이너의 실행과 종료를 담당하는 런타임이다. 공식 릴리스의 Linux amd64 바이너리를 내려받아 `/usr/local`에 압축을 풀었다. 확인한 버전은 **v2.4.3**이다.

설치 중 처음 받은 압축 파일에서 `unexpected end of file` 오류가 발생했다. 당시 다운로드 명령에는 리다이렉트를 따라가는 `-L` 옵션이 빠져 있었다. GitHub 릴리스의 실제 다운로드 주소로 이동하도록 명령을 `curl -fL`로 바꿨다.

```bash
curl -fL --retry 3 \
  -o containerd-2.4.3-linux-amd64.tar.gz \
  https://github.com/containerd/containerd/releases/download/v2.4.3/containerd-2.4.3-linux-amd64.tar.gz

sudo tar Cxzvf /usr/local containerd-2.4.3-linux-amd64.tar.gz
```

이어서 공식 서비스 파일을 저장하고 systemd에 등록했다.

```bash
sudo mkdir -p /usr/local/lib/systemd/system

curl -fL https://raw.githubusercontent.com/containerd/containerd/main/containerd.service \
  | sudo tee /usr/local/lib/systemd/system/containerd.service > /dev/null

sudo systemctl daemon-reload
sudo systemctl enable --now containerd
```

처음에는 `sudo curl ... > 서비스파일` 형태로 실행해 `Permission denied`가 발생했다. `sudo`는 curl에 적용되고 `>`는 현재 사용자의 셸에서 처리되기 때문이다. `sudo tee`를 사용해 관리자 권한으로 파일을 썼다.

`daemon-reload`를 실행하면 systemd가 서비스 정의를 다시 읽는다. `enable --now`는 부팅 시 서비스가 자동으로 시작되도록 등록하고 지금 바로 서비스를 시작한다.

## 3. runc 설치

공식 가이드의 두 번째 단계에 따라 runc를 설치했다. runc는 containerd의 요청을 받아 실제 컨테이너 프로세스를 생성하는 저수준 런타임이다.

가이드에서는 아키텍처에 맞는 바이너리를 내려받아 아래 명령으로 설치한다. 이 기록에는 설치 후 확인한 버전만 남아 있다.

```bash
sudo install -m 755 runc.amd64 /usr/local/sbin/runc
```

최종 확인한 runc 버전은 **1.6.0**이다.

## 4. CNI plugins 설치

공식 가이드의 세 번째 단계에 따라 CNI plugins를 `/opt/cni/bin`에 설치했다. 실습에서는 내려받은 압축 파일을 `cni.tgz`라는 이름으로 사용했다.

```bash
sudo mkdir -p /opt/cni/bin
sudo tar Cxzvf /opt/cni/bin cni.tgz
```

출력에서 `bridge`, `loopback`, `host-local`, `portmap` 등 플러그인 파일이 풀리는 것을 확인했다. 이 파일들은 컨테이너 네트워크 구성에 사용하는 기본 도구들이다. 이 단계에서는 CNI를 선택하기 전이었다. 이후 [4편](/posts/kubeadm-04-cilium/)에서 Cilium을 설치했다.

## 5. 설치 결과 확인

15:55에 containerd와 runc의 버전을 확인했다. 이때 containerd 서비스는 `active` 상태였다.

```bash
containerd --version
runc --version
sudo systemctl is-active containerd
```

| 항목 | 확인 결과 |
| --- | --- |
| containerd | v2.4.3 |
| runc | 1.6.0 |
| containerd 서비스 | active |

## 6. config.toml 생성과 systemd cgroup 설정

기본 설치를 마친 뒤 Kubernetes 컨테이너 런타임 문서의 containerd 설정 항목으로 돌아왔다. 공식 바이너리 설치 후 기본 설정을 파일로 저장하고 Ubuntu의 systemd에 맞춰 런타임의 cgroup 관리 방식을 설정했다.

처음 `sudo containerd config default > /etc/containerd/config.toml`을 실행했을 때 `Permission denied`가 발생했다. 앞서 서비스 파일을 저장할 때처럼, 리다이렉션을 처리하는 셸에 쓰기 권한이 없어서 `sudo tee`로 저장했다.

실습에서는 먼저 `config.yaml`로 저장했다가 파일 이름을 `config.toml`로 바꿨다. `containerd config default`의 출력 형식은 TOML이며 최종 설정 파일 경로는 `/etc/containerd/config.toml`이다.

```bash
sudo mkdir -p /etc/containerd/
sudo containerd config default | sudo tee /etc/containerd/config.yaml > /dev/null
sudo mv /etc/containerd/config.yaml /etc/containerd/config.toml
sudo vi /etc/containerd/config.toml
```

처음 생성할 때부터 `sudo tee /etc/containerd/config.toml`로 저장하면 이름 변경 과정은 생략할 수 있다.

containerd 2.x의 runc 옵션에서 `SystemdCgroup` 값을 `true`로 바꿨다. 변경한 항목만 발췌했다.

```toml
[plugins.'io.containerd.cri.v1.runtime'.containerd.runtimes.runc.options]
  SystemdCgroup = true
```

이렇게 설정하면 runc가 systemd를 통해 컨테이너의 cgroup을 관리한다. Ubuntu에서 OS 서비스를 관리하는 systemd에 컨테이너의 cgroup 관리 방식도 맞췄다. 이후 kubelet을 설치할 때도 런타임과 같은 드라이버를 사용하도록 확인할 예정이다.

## 7. 재시작 및 실행 상태 확인

설정을 저장한 뒤 containerd를 재시작했다.

```bash
sudo systemctl restart containerd
sudo systemctl is-active containerd.service
```

```text
active
```

재시작 후 서비스가 실행 중임을 확인했다. 이 단계에서 CRI 활성화 여부는 별도로 점검하지 않았다. [3편](/posts/kubeadm-03-init/)에서는 Kubernetes 패키지를 설치하고 클러스터를 초기화한다.

[^containerd-guide]: [containerd 공식 설치 가이드](https://github.com/containerd/containerd/blob/main/docs/getting-started.md). main 브랜치 문서는 이후 변경될 수 있다.
[^kubernetes-runtime]: [Kubernetes 컨테이너 런타임 문서](https://kubernetes.io/ko/docs/setup/production-environment/container-runtimes/).

[← 1편](/posts/kubeadm-01-ubuntu/) · [시리즈 목록](/archive/#kubeadm) · [3편 →](/posts/kubeadm-03-init/)
