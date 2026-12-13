---
type: Homelab
title: "홈랩 구축기 1편: 노트북에 Proxmox를 설치하고 Terraform으로 VM 만들기"
description: "Rocky Linux 클라우드 이미지로 Proxmox 템플릿을 만들었다. Terraform은 Proxmox 호스트에서 실행해 워커 두 대를 구성했다."
status: stable
tags: [homelab, proxmox, terraform, cloud-init, rocky-linux]
---

노트북에 Proxmox를 설치하고 같은 공유기에 물린 데스크톱에서 접속했다. 집에 있는 시간이 별로 없어 밖에서도 원격으로 작업할 수 있게 설정하기로 했다.

Proxmox 호스트에 Cloudflare Tunnel 커넥터를 설치하고 연결 상태를 확인했다. 도메인을 연결한 뒤 Cloudflare에서 보안 설정을 했다.

## 1. Minimal ISO를 등록한 뒤 Terraform을 쓰기로 했다

리눅스마스터를 준비하면서 레드햇 계열인 Rocky Linux 8.8을 골랐다. K3s 워커를 여러 대 만들 생각이라 설치할 때마다 패키지를 내려받는 Boot ISO보다 Minimal ISO가 나아 보였다. Proxmox의 `local` 스토리지에서 `Download from URL`로 한 번만 받아 두면 됐다.

ISO를 등록한 뒤 IaC도 연습할 겸 VM 생성부터 Terraform으로 해 보기로 했다.

이번에는 OS가 이미 설치된 가상 디스크 이미지가 필요했다. Proxmox에서 LVM을 관리할 수 있어서 Rocky Linux 8의 GenericCloud 이미지 중 Base 버전(`qcow2`)을 받았다.

## 2. 워커로 쓸 VM의 원본 만들기

Proxmox 호스트에서 빈 VM을 만들고 `local-lvm`으로 가져온 디스크를 `scsi0`에 붙였다. 이 글의 VM ID와 파일명, IP는 예시다. `scsi0`에 들어갈 볼륨 이름은 `qm importdisk` 결과에 맞춰야 한다.

```bash
qm create 9100 --name rocky8-template --net0 virtio,bridge=vmbr0
qm importdisk 9100 rocky8-genericcloud.qcow2 local-lvm
qm set 9100 --scsihw virtio-scsi-pci --scsi0 local-lvm:vm-9100-disk-0
qm set 9100 --ide2 local-lvm:cloudinit
qm set 9100 --boot c --bootdisk scsi0
qm set 9100 --serial0 socket --vga serial0
qm set 9100 --agent enabled=1
qm template 9100
```

디스크를 두 개 붙였다. `scsi0`에는 Rocky Linux가 들어 있고 `ide2`에는 Proxmox가 만든 cloud-init 설정이 들어간다. 두 번째 드라이브 덕분에 VM을 복제할 때마다 IP와 SSH 공개키를 넘겨줄 수 있다.

마지막에 `qm template`을 실행하고 나면 이 VM은 복제용으로 남는다. 실제로 부팅할 VM은 Terraform으로 만들었다.

## 3. Terraform을 어디서 실행할까

처음에는 맥북에서 Terraform을 실행할 생각이었다. 그런데 외부에서 Proxmox에 접근하는 데 애를 먹었다.

코드는 다른 컴퓨터에서 편집하되 `plan`과 `apply`는 Proxmox 호스트에서 실행하기로 했다. 그러면 API 주소에 `localhost`를 쓸 수 있다. Terraform용 API 토큰에는 VM을 생성할 권한을 따로 줬다.

워커 두 대의 설정은 맵에 담았다. Terraform 변수 파일에서 워커마다 다르게 넘긴 값만 추렸다.

```hcl
vm_configs = {
  worker-a = {
    vmid = 201
    ip   = "ip=192.0.2.21/24,gw=192.0.2.1"
  }
  worker-b = {
    vmid = 202
    ip   = "ip=192.0.2.22/24,gw=192.0.2.1"
  }
}
```

맥북에서 만든 SSH 공개키는 cloud-init으로 VM에 넣었다. 그런데 VM에는 공인 IP가 없었다. Cloudflare Tunnel로 Proxmox 관리 화면에는 접속할 수 있었지만 VM에는 SSH로 바로 접속할 수 없었다.

[시리즈 목록](/archive/#homelab) · [2편 →](/posts/homelab-02-oci/)
