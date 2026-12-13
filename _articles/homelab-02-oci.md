---
type: Homelab
title: "홈랩 구축기 2편: OCI에 SSH가 안 됐던 이유와 Tailscale로 집까지 연결하기"
description: "OCI에서 인터넷 게이트웨이를 만들고 22번 포트를 열어도 SSH가 안 됐다. 퍼블릭 서브넷의 라우팅을 고친 뒤 OCI와 집의 VM을 Tailscale로 연결했다."
status: stable
tags: [homelab, oci, terraform, tailscale, ssh, networking]
---

[1편](/posts/homelab-01-proxmox/)에서 만든 워커 두 대는 집에 있다. K3s 컨트롤 플레인은 Oracle Cloud Infrastructure(OCI)에 두기로 했다. 집에서는 x86_64 VM을 쓰고 OCI에서는 ARM 인스턴스를 골랐다.

VCN과 퍼블릭 서브넷까지 만들고 인스턴스 생성을 눌렀다. 선택한 가용성 도메인에 남는 용량이 없었다.

## 1. 일주일 동안 인스턴스 한 대 기다리기

OCI 콘솔에서 설정을 스택으로 저장해 보니 Terraform 코드를 내려받을 수 있었다. 이 코드로 인스턴스 생성 요청을 자동화해 보기로 했다.

Terraform을 설치해 둔 Proxmox 호스트에 스택 코드를 옮겼다. OCI API 인증을 설정한 뒤 실행 계획을 확인했다.

```bash
terraform init
terraform plan
```

`plan`이 정상적으로 실행되는지 확인한 뒤 Claude가 작성한 셸 스크립트를 백그라운드에서 실행했다. `terraform apply`가 실패하면 60초 뒤에 다시 시도하고 성공하면 텔레그램으로 알림을 보낸다. 봇과 대화창을 열고 `/start`를 보내 둬야 알림을 받을 수 있다.

정작 처음에 빼먹은 건 SSH 공개키였다. 스택을 다시 만들고 `main.tf`의 인스턴스 `metadata`에 공개키가 들어갔는지 확인했다. 이 키를 cloud-init이 인스턴스에 등록한다.

일주일 내내 생성에 실패하다가 유료 계정으로 전환한 뒤에야 인스턴스가 만들어졌다.

이번에는 SSH가 안 됐다.

## 2. 퍼블릭 서브넷에서 빠진 경로

VCN을 다시 보니 인터넷 게이트웨이가 없었다. 게이트웨이를 만들고 SSH용 TCP 22번 인바운드 규칙을 추가했다. 그래도 접속이 안 됐다.

Rocky Linux의 `firewalld`를 의심했다. cloud-init 설정을 고쳐서 인스턴스를 다시 만들 생각까지 했다.

원인은 OCI 라우팅 설정에 있었다. 기본 라우팅 테이블은 있었지만 퍼블릭 서브넷에서 인터넷 게이트웨이로 가는 경로가 빠져 있었다. 새 라우팅 테이블에 인터넷 게이트웨이를 다음 홉으로 지정한 경로를 추가하고 인스턴스가 속한 퍼블릭 서브넷에 연결했다.

## 3. Proxmox를 거쳐 집에 있는 VM에 접속하기

집에 있는 워커 VM에는 공인 IP가 없었고 기존 Cloudflare Tunnel 설정으로는 VM에 바로 접속할 수 없었다.

먼저 맥북과 Proxmox 호스트를 같은 Tailscale 네트워크에 등록했다. 맥북에서 호스트까지는 Tailscale로 가고 거기서 VM의 사설 IP로 SSH를 한 번 더 걸었다.

```text
맥북 ── Tailscale ──▶ Proxmox 호스트 ── 집 내부망 ──▶ 워커 VM
```

VM에 넣어 둔 공개키와 짝이 맞는 개인키는 맥북에 있었다. 개인키 파일을 호스트에 복사하기는 꺼려져서 SSH 에이전트 포워딩을 썼다. 아래 키 파일명과 접속 주소는 예시다.

```bash
# 맥북
ssh-add ~/.ssh/lab_key
ssh -A admin@pve-lab
```

```bash
# Proxmox 호스트
ssh-add -l
ssh lab@192.0.2.21
```

Proxmox 호스트에서 `ssh-add -l`로 맥북의 에이전트에 등록한 키가 보이는지 확인한 뒤 VM에 접속했다.

## 4. 각 노드에도 Tailscale 설치

이제 워커에 들어가서 직접 Tailscale을 설치할 수 있었다. 패키지를 설치한 뒤 각 워커와 OCI 인스턴스에서 서비스를 켜고 같은 네트워크에 등록했다.

```bash
sudo systemctl enable --now tailscaled
sudo tailscale up
```

[K3s를 설치할 때](/posts/homelab-03-k3s/)는 각 노드의 Tailscale IP를 노드 IP로 지정했다.

[← 1편](/posts/homelab-01-proxmox/) · [시리즈 목록](/archive/#homelab) · [3편 →](/posts/homelab-03-k3s/)
