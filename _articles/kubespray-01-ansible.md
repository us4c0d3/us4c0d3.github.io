---
type: Kubernetes
title: "Kubespray 설치 실습 1편: Mac에서 Rocky Linux 노드 네 대에 Ansible 연결하기"
description: "인벤토리 경로를 바로잡고 Rocky Linux 8 노드 네 대에 Python 3.12를 설치했다. Ansible ping 결과에서 각 노드가 실제로 사용한 Python 경로를 확인했다."
date: 2026-12-14
practice_from: 2026-12-11
status: stable
tags: [kubespray, ansible, homelab, rocky-linux, python]
---

[홈랩에 설치했던 K3s](/posts/homelab-03-k3s/)를 지우고 이번에는 Kubespray로 Kubernetes를 설치해 보기로 했다. Mac에서 Ansible을 실행하고 Rocky Linux 8 노드 네 대에 SSH로 접속하는 구성이다.

## 1. requirements.txt를 찾을 수 없었다

Kubespray의 Ansible 설치 예시를 따라 가상환경을 만들었다. 패키지를 설치하려는데 두 줄에서 연달아 오류가 났다.

```text
cd: no such file or directory: kubespray
ERROR: Could not open requirements file: [Errno 2] No such file or directory: 'requirements.txt'
```

예시의 `KUBESPRAYDIR=kubespray`는 디렉터리 이름을 변수에 넣는 줄이다. 아직 저장소를 받지 않은 상태라 `cd $KUBESPRAYDIR`부터 실패했다. 이어서 실행한 `pip`도 현재 디렉터리에서 `requirements.txt`를 찾지 못했다.

저장소를 먼저 받고 같은 순서로 다시 실행했다.

```bash
git clone https://github.com/kubernetes-sigs/kubespray.git
VENVDIR=kubespray-venv
KUBESPRAYDIR=kubespray
python3 -m venv $VENVDIR
source $VENVDIR/bin/activate
cd $KUBESPRAYDIR
pip install -r requirements.txt
```

Mac의 Python 3.14 가상환경에 Ansible 14.7.0과 ansible-core 2.21.7이 설치됐다.

## 2. 인벤토리에 노드와 역할 지정하기

`node1`에 컨트롤 플레인과 etcd를 같이 두고 나머지 세 대는 워커로 지정했다. `node1`과 `node4`는 ARM64, `node2`와 `node3`은 x86_64다.

`ansible_host`에는 Mac에서 SSH로 접속할 주소를 적었다. 아래 주소는 예시다.

```ini
[all]
node1 ansible_host=192.0.2.11
node2 ansible_host=192.0.2.12
node3 ansible_host=192.0.2.13
node4 ansible_host=192.0.2.14

[kube_control_plane]
node1

[etcd]
node1

[kube_node]
node2
node3
node4
```
{: data-file="inventory.ini"}

네 노드에 공통으로 쓸 SSH 사용자명과 개인키 경로, 포트는 인벤토리 옆의 `group_vars/all/all.yml`에 적었다.

## 3. 인벤토리에 네 대를 적었는데 localhost만 나왔다

```bash
ansible -i inventory/mycluster/inventory.ini all -m ping
```

```text
[WARNING]: No inventory was parsed, only implicit localhost is available
[WARNING]: provided hosts list is empty, only localhost is available. Note that the implicit localhost does not match 'all'
```

`-i`에 예시 경로를 그대로 넘겼다. 상대 경로의 기준은 명령을 실행한 디렉터리다. `inventory.ini`가 있는 디렉터리에서 실행할 때는 파일명만 주면 된다.

```bash
ansible -i inventory.ini all -m ping
```

이 경고가 떴을 때는 SSH 접속까지 가지도 못했다. Ansible이 인벤토리를 읽지 못해서 `all`에 해당하는 호스트가 한 대도 없었다.

## 4. 원격 노드에서 어떤 Python을 썼나

인벤토리 경로를 고치고 나니 이번에는 노드에 Python이 없다는 오류가 났다. Ansible의 `raw` 모듈을 쓰면 원격 노드에 Python이 없어도 셸 명령을 실행할 수 있다. 이 모듈로 `dnf install -y python3`를 실행했다.

12월 12일에 워커에서 직접 확인한 Python 버전은 3.6.8이었다. Mac에 설치한 ansible-core 2.21의 원격 노드 지원 범위보다 낮은 버전이다. 당시 ping 실패 로그가 남아 있지 않아 버전 차이가 직접 원인이었는지는 확인하지 못했다.

12월 14일에는 네 노드에 Python 3.12를 설치한 뒤 다시 `ping`을 실행했다. 한 번 더 `No inventory was parsed` 경고가 떴다. Ansible이 찾은 경로는 `inventory/inventory.ini`였다. 인벤토리를 둔 `cluster` 디렉터리가 경로에서 빠져 있었다.

인벤토리를 제대로 읽은 실행에서는 네 대 모두 `SUCCESS`와 `pong`을 반환했다. 아래는 `node1`의 출력이다.

```text
node1 | SUCCESS => {
    "ansible_facts": {
        "discovered_interpreter_python": "/usr/bin/python3.12"
    },
    "changed": false,
    "ping": "pong"
}
```

`discovered_interpreter_python`을 보니 네 대 모두 `/usr/bin/python3.12`를 썼다. Mac에서 SSH로 접속해 각 노드에서 Python 모듈을 실행하는 데까지 성공했다.

[시리즈 목록](/archive/#kubespray) · [2편 →](/posts/kubespray-02-rocky8/)
