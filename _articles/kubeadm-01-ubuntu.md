---
type: Kubernetes
title: "kubeadm 설치 실습 1편: 단일 VM 생성과 Ubuntu 초기 설정"
description: Ubuntu VM 한 대에서 호스트명, 패키지, 네트워크와 Swap 상태를 확인했다.
date: 2026-12-08
status: stable
tags: [kubeadm, ubuntu, openstack, networking, swap]
---

> 이 시리즈의 호스트명과 접속 주소는 예시 값이다. 명령을 실행할 때는 실습 환경에 맞게 바꿔야 한다.

OpenStack VM 한 대에서 Control Plane과 일반 워크로드를 함께 실행하기로 했다. 우선 Ubuntu 초기 설정을 마치고 네트워크와 Swap 상태를 확인했다.

## VM 사양과 호스트명

| 항목 | 실습 사양과 예시 값 |
| --- | --- |
| OS | Ubuntu Server 24.04.4 LTS |
| 할당 사양 | 2 vCPU, RAM 4 GB, 디스크 40 GB |
| OS에서 확인한 리소스 | 메모리 3.8 GiB, 루트 파티션 39 GB |
| 예시 로그인 계정 | `labuser` |
| 호스트명 | `ubuntu-vm` → `lab-cp01` |

kubelet이 기본적으로 호스트명을 노드 이름으로 사용하므로 초기화 전에 이름을 정했다. 아래 명령은 당시 기록에서 정리한 순서다.

```bash
cat /etc/os-release
free -h
lsblk
sudo hostnamectl set-hostname lab-cp01
sudo nano /etc/hosts
hostname
```

`/etc/hosts`의 로컬 항목을 수정한 뒤 `hostname`을 실행하니 `lab-cp01`이 출력됐다.

```text
127.0.0.1 localhost
127.0.1.1 lab-cp01
```

## 패키지 준비

OS 패키지를 업데이트했다. 이후 Kubernetes APT 저장소에 필요한 세 도구를 확인했을 때 모두 최신 버전이었다.

```bash
sudo apt update
sudo apt upgrade -y
sudo apt install curl ca-certificates gpg -y
```

## 네트워크와 Swap

```bash
ip -br addr
ip route
sudo cat /etc/netplan/*.yaml
swapon --show
```

VM 네트워크 인터페이스의 주소는 `192.0.2.10/24`, 기본 게이트웨이는 `192.0.2.1`이었다. cloud-init이 작성한 Netplan의 DHCP 설정을 유지했다. `swapon --show` 출력이 비어 있었고 `free -h`의 Swap 합계도 0 B여서 별도의 비활성화 작업은 생략했다.

12월 8일 00:18:24(KST)는 초기 설정을 마치고 결과를 보고한 시각이다. VM을 만든 시각과 각 명령을 실행한 시각은 남아 있지 않다.

이 단계에서는 재부팅 후 IP와 Swap 유지 여부까지 확인하지 않았다. [2편](/posts/kubeadm-02-containerd/)에서는 IPv4 포워딩과 containerd를 설정했다.

[시리즈 목록](/archive/#kubeadm) · [2편 →](/posts/kubeadm-02-containerd/)
