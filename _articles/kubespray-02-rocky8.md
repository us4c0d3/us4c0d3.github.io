---
type: Kubernetes
title: "Kubespray 설치 실습 2편: Rocky Linux 8에서 swapoff부터 containerd까지"
description: "스왑 해제 중 발생한 OOM과 Python 3.12의 SELinux 바인딩 문제를 확인했다. 네 노드 모두 ctr 실행에 필요한 glibc 버전을 찾지 못해 Rocky 8 실습을 중단했다."
date: 2026-12-14 03:00:50 +0900
status: stable
tags: [kubespray, homelab, rocky-linux, ansible, tailscale, selinux, containerd]
---

[1편](/posts/kubespray-01-ansible/)에서 Rocky Linux 8 노드 네 대가 모두 Ansible `ping`에 `pong`으로 응답했다. 설치 플레이북을 실행하자 `node1`에서 스왑을 끄는 작업이 실패했다. 나머지 세 대는 같은 단계를 통과했다.

## 1. Tailscale에서 확인한 MTU와 Calico 설정값

노드 간 통신에는 Tailscale을 쓰기로 했다. Mac에서 Ansible의 `raw` 모듈로 각 노드의 인터페이스를 확인했다. 아래 명령은 인벤토리 경로를 줄여 적었다.

```bash
ansible -i inventory.ini all -m raw -a "ip link show tailscale0"
```

네 노드 모두 `tailscale0`의 MTU가 1280이었다. Calico에서 IPv4 VXLAN을 쓰는 경우 헤더 50바이트를 빼면 1230이 된다. `calico_mtu: 1230`은 이렇게 계산한 설정 후보였다. 실제 노드에 적용한 값까지는 확인하지 못했다.

## 2. 복사한 플레이북에서 role을 찾지 못했다

복사해 둔 `cluster.yml`을 실행했더니 100번째 줄에서 YAML 문서가 하나 더 시작됐다.

```text
[ERROR]: YAML parsing failed: Expected a single document in the stream but found another document.
```

다음 실행은 `boilerplate.yml`에서 멈췄다.

```text
The role 'dynamic_groups' was not found
```

두 번 모두 실행 초기에 `No config file found; using defaults`가 찍혔다. Ansible이 출력한 role 검색 경로에는 Kubespray 저장소의 `roles/`가 없었다. 이후 실행 로그에는 원본 저장소의 `kubernetes/preinstall` 작업 경로가 찍혔다.

## 3. 스왑은 691Mi를 쓰는데 가용 메모리는 4.1Gi였다

`Disable swap` 작업이 `node1`에서 실패한 뒤 `free -h`로 메모리 사용량을 확인했다.

```text
              total        used        free      shared  buff/cache   available
Mem:          5.4Gi       1.2Gi       2.5Gi        65Mi       1.7Gi       4.1Gi
Swap:         1.8Gi       691Mi       1.1Gi
```

실패 후에 조회한 값이라 오류가 난 순간에 메모리가 얼마나 남아 있었는지는 알 수 없었다. 이번엔 `node1`에서 직접 스왑 파일을 지정했다.

```text
$ sudo swapoff /.swapfile
swapoff: /.swapfile: swapoff failed: Cannot allocate memory
```

Ansible을 거치지 않아도 같은 오류가 났다. 다시 조회했을 때 스왑 사용량은 544Mi로 줄었지만 스왑 파일은 여전히 활성 상태였다.

`sudo journalctl -k -b --no-pager`로 커널 로그를 확인했다. 처음 실패했을 때와 직접 재시도했을 때 모두 `ocid.service`의 메모리 cgroup이 로그에 남았다.

```text
node1 kernel: Memory cgroup stats for /system.slice/ocid.service:
node1 kernel: swapoff invoked oom-killer: gfp_mask=0x6200ca(GFP_HIGHUSER_MOVABLE), order=0, oom_score_adj=0
```

재시도 중 커널이 스왑 페이지를 해당 cgroup의 메모리 사용량에 반영하다가 한도에 걸렸다. 이때 OOM으로 종료된 프로세스는 `ocid.service` 소속 Python 3.6이었다. Ansible이 사용한 Python 3.12와는 별개였다.

이후 `free -h`에서 스왑 용량이 0B로 바뀐 것을 확인했다. 활성 스왑 장치도 없었다. 03:00:50에 기록된 플레이북 실행 요약을 보니 `Disable swap`을 통과하고 다음 단계까지 진행했다.

## 4. 같은 노드에서 Python에 따라 달라진 import 결과

이번에는 네 대 모두 `Set selinux policy`에서 멈췄다. `node4`에 나온 오류다.

```text
Failed to import the required Python library (libselinux-python) on node4's Python /usr/bin/python3.12.
```

Ansible의 `raw` 모듈로 SELinux 상태와 RPM 설치 여부를 확인하고 노드에 있는 두 Python에서 각각 `import selinux`를 실행했다.

```bash
ansible -i ../inventory/cluster/inventory.ini all -m raw -a '
  getenforce
  rpm -q python3-libselinux
  /usr/libexec/platform-python -c "import selinux; print(selinux.__file__)"
  /usr/bin/python3.12 -c "import selinux; print(selinux.__file__)"
'
```

네 노드 모두 SELinux는 `Enforcing`이었고 `python3-libselinux` RPM도 설치돼 있었다. 두 Python의 실행 결과는 달랐다.

| 실행 파일 | 결과 |
| --- | --- |
| `/usr/libexec/platform-python` | `/usr/lib64/python3.6/site-packages/selinux/__init__.py` |
| `/usr/bin/python3.12` | `ModuleNotFoundError: No module named 'selinux'` |

RPM에 들어 있는 바인딩은 Python 3.6용이었다. [1편](/posts/kubespray-01-ansible/)에서 `pong`을 반환했던 Python 3.12에서는 이 모듈을 불러올 수 없었다.

Python 3.12용 바인딩을 직접 빌드하는 방안은 보류했다. 이번 실습에서는 기존 SELinux 정책을 확인하는 임시 도구를 썼다. 네 노드 모두 로드된 정책이 `targeted`였고 현재 모드와 설정 파일의 모드가 모두 `enforcing`이었다.

03:41:28에 기록된 사전 점검 결과는 네 노드 모두 `ok=6 changed=0 unreachable=0 failed=0 skipped=0 rescued=0 ignored=0`이었다. 마지막 줄에 점검 범위가 적혀 있었다.

```text
Inspection only. No cluster installation performed.
```

## 5. 네 노드 모두 ctr 실행에 실패했다

03:47:19에 기록된 설치 로그를 보면 네 노드 모두 containerd 디렉터리를 만드는 작업까지 진행했다. 다음으로 [기본 런타임 명세를 생성하는 작업](https://github.com/kubernetes-sigs/kubespray/blob/227e7acd37301ff49fc7ce95ea8d1f3ab6248668/roles/container-engine/containerd/tasks/main.yml#L46-L54)에서 아래 명령이 네 대 모두 종료 코드 1을 반환했다.

```bash
/usr/local/bin/ctr oci spec
```

`ctr`이 요구하는 `GLIBC_2.32`와 `GLIBC_2.34` 심벌 버전을 `/lib64/libc.so.6`에서 찾지 못했다. ARM64 두 대와 x86_64 두 대에서 같은 오류가 났다.

Mac에서 확인한 Kubespray 커밋은 `227e7acd3`이었다. 이 버전의 [containerd 문서](https://github.com/kubernetes-sigs/kubespray/blob/227e7acd37301ff49fc7ce95ea8d1f3ab6248668/docs/CRI/containerd.md#L160-L166)에는 Rocky 8처럼 glibc가 2.34보다 오래된 환경에서 정적 바이너리를 선택하는 옵션이 있다.

```yaml
containerd_static_binary: true
```
{: data-file="group_vars/all/all.yml"}

별도의 x86_64 컨테이너에서는 정적 `ctr`을 실행하는 데 성공했다. ARM64에서는 실행 결과를 확인하지 못했다.

| 환경 | 확인한 결과 |
| --- | --- |
| 모의 인벤토리 | 아키텍처별로 containerd-static 2.3.7 아카이브와 체크섬을 선택했다. |
| 별도 Rocky 8 x86_64 컨테이너 | glibc 2.28에서 정적 `ctr`로 `oci spec`을 실행했다. 종료 코드는 0, `ociVersion`은 1.3.0이었다. |
| 홈랩 네 노드 | 정적 바이너리 옵션으로 재시도한 결과는 없다. |

Python 바인딩과 glibc 호환성 문제가 잇따라 Rocky 8 실습은 여기서 중단했다. 클러스터 설치를 마치지 못했고 노드의 `Ready` 상태도 확인하지 못했다. 다음에는 노드를 초기화한 뒤 Rocky 9로 다시 구성해 설치를 시도하기로 했다.

[← 1편](/posts/kubespray-01-ansible/) · [시리즈 목록](/archive/#kubespray)
