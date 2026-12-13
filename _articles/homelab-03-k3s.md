---
type: Homelab
title: "홈랩 구축기 3편: Rocky Linux 8에서 K3s가 뜨지 않았다"
description: "Rocky Linux 8에서 cgroup v1 때문에 kubelet이 실행되지 않았다. cgroup v2로 전환하고 재부팅한 뒤 컨트롤 플레인의 Ready 상태를 확인했다."
status: stable
tags: [homelab, kubernetes, k3s, tailscale, rocky-linux, cgroup]
---

[2편](/posts/homelab-02-oci/)에서 OCI의 ARM 인스턴스와 집에 있는 Proxmox VM을 Tailscale로 연결했다. OCI에 K3s 서버를 설치하고 집에 있는 VM들을 워커로 붙이기로 했다. 나중엔 cloud-init으로 설치까지 자동화하고 싶었지만 일단 셸에서 하나씩 실행해 봤다.

## 1. Tailscale 주소로 K3s 설치

노드끼리 Tailscale로 통신하도록 K3s에 `--node-ip`로 각 노드의 Tailscale IP를 넘기고 Flannel에는 `--flannel-iface`로 `tailscale0`을 지정했다.

컨트롤 플레인에서 실행한 명령이다. 이 글에서는 실제 Tailscale IP와 토큰을 변수로 바꿨다. `SERVER_IP`는 컨트롤 플레인의 Tailscale IP다.

```bash
curl -sfL https://get.k3s.io | \
  INSTALL_K3S_EXEC="--node-ip=$SERVER_IP --flannel-iface=tailscale0" sh -
```

당시 설치한 버전은 `v1.35.4+k3s1`이었다.

## 2. kubeconfig 읽기 권한과 kubectl 경로

설치 직후 노드 목록을 조회하려는데 명령을 실행할 때마다 오류가 달라졌다.

```text
$ kubectl get nodes
error: error loading config file "/etc/rancher/k3s/k3s.yaml": open /etc/rancher/k3s/k3s.yaml: permission denied

$ sudo kubectl get nodes
sudo: kubectl: 명령이 없습니다
```

일반 사용자로는 K3s가 만든 관리자 kubeconfig를 읽을 수 없었다. `sudo`로 실행하면 이번엔 실행 파일을 찾지 못했다. 경로를 전부 적었다.

```text
$ sudo /usr/local/bin/kubectl get nodes
Error from server (ServiceUnavailable): the server is currently unable to handle the request
```

절대 경로로 실행하니 API 서버가 `ServiceUnavailable`을 반환했다. 당시에는 `/etc/rancher/k3s/k3s.yaml`의 권한을 `644`로 바꿔 다시 조회했다. 이번엔 6443 포트에서 `connection refused`가 났다.

## 3. kubelet이 종료된 이유

```text
failed to validate kubelet configuration, error: kubelet is configured to not run on a host using cgroup v1.
```

리눅스는 cgroup으로 프로세스들을 묶어 CPU나 메모리 사용량을 관리한다. 이때 쓴 Rocky Linux 8 이미지는 cgroup v1으로 부팅했고 설치한 버전의 kubelet은 그 상태에서 실행을 거부했다.

OS에서 cgroup v2를 쓰기로 했다. 컨트롤 플레인에서 커널 부팅 인자에 `systemd.unified_cgroup_hierarchy=1`을 추가했다. systemd가 cgroup v2의 단일 계층을 쓰도록 하는 옵션이다.

```bash
sudo grubby --update-kernel=ALL --args="systemd.unified_cgroup_hierarchy=1"
sudo reboot
```

재부팅하고 `kubectl get nodes`를 실행하니 컨트롤 플레인이 `Ready`로 표시됐다. 노드 이름은 예시다.

```text
NAME      STATUS   ROLES           AGE    VERSION
lab-cp    Ready    control-plane   116s   v1.35.4+k3s1
```

## 4. 워커에서도 cgroup 문제로 에이전트가 뜨지 않았다

워커에서는 컨트롤 플레인의 Tailscale IP와 조인 토큰을 넘겨 K3s 에이전트를 설치했다. `NODE_IP`는 명령을 실행하는 워커의 Tailscale IP다. `K3S_TOKEN`에는 서버의 `/var/lib/rancher/k3s/server/node-token`에서 확인한 조인 토큰이 필요하다.

```bash
curl -sfL https://get.k3s.io | \
  K3S_URL="https://${SERVER_IP}:6443" \
  K3S_TOKEN="${K3S_TOKEN}" \
  INSTALL_K3S_EXEC="--node-ip=$NODE_IP --flannel-iface=tailscale0" sh -
```

이번에는 `k3s-agent`가 cgroup 문제로 뜨지 않았다. 집에 있는 VM에서도 같은 커널 인자를 추가했다. 이 VM에서는 재부팅 전에 GRUB 설정 파일도 다시 만들었다.

```bash
sudo grubby --update-kernel=ALL --args="systemd.unified_cgroup_hierarchy=1"
sudo grub2-mkconfig -o /boot/grub2/grub.cfg
sudo reboot
```

## 5. 사용자 홈에 kubeconfig 복사

K3s를 재시작하면 `/etc/rancher/k3s/k3s.yaml`을 읽을 때 다시 권한 오류가 날 수 있다. 이후 모니터링을 구성하면서 정리한 방법은 이 파일을 `~/.kube/config`로 복사해 쓰는 것이다. 사본의 소유자를 현재 사용자로 바꾸고 권한을 `600`으로 설정한 뒤 셸에서 이 파일을 지정한다.

```bash
export KUBECONFIG=$HOME/.kube/config
```

[← 2편](/posts/homelab-02-oci/) · [시리즈 목록](/archive/#homelab) · [4편 →](/posts/homelab-04-grafana/)
