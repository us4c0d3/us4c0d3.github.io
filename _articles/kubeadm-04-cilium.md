---
type: Kubernetes
title: "kubeadm 설치 실습 4편: Cilium 설치와 단일 노드 스케줄링 설정"
description: "Cilium 1.20.5 설치 후 단일 노드의 스케줄링 제한을 해제했다. 통신 테스트 79개가 성공했고 59개가 생략됐다."
date: 2026-12-09
status: stable
tags: [kubernetes, kubeadm, cilium, cni, taint, single-node]
---

> 이 시리즈의 호스트명과 접속 주소는 예시 값이다. 명령을 실행할 때는 실습 환경에 맞게 바꿔야 한다.

Cilium 1.20.5를 설치하고 Cilium, Operator, Envoy 구성요소가 정상적으로 실행되는 것을 확인했다. 통신 테스트를 실행하자 taint 때문에 테스트 Pod가 배치되지 않았다. Pod가 준비되기를 기다리다 제한 시간이 지났다. 단일 노드에서 Control Plane과 일반 워크로드를 함께 실행하려고 control-plane의 NoSchedule taint를 제거했다. 통신 테스트를 다시 실행하니 79개 테스트(306 actions)가 모두 성공했다. 59개 테스트와 1개 시나리오는 생략됐다.

## 1. CNI 선택

[3편](/posts/kubeadm-03-init/)에서는 Pod CIDR을 지정해 클러스터를 초기화했다. Flannel도 검토했지만 이번 실습에는 **Cilium**을 선택했다.

[Cilium Quick Installation](https://docs.cilium.io/en/stable/gettingstarted/k8s-install-default/) 문서의 Create the Cluster 단계는 이미 마쳤으므로 Install the Cilium CLI부터 진행했다. Cilium을 선택한 뒤 추가로 kubeadm reset을 실행하거나 재초기화한 결과는 이 글을 쓰는 시점까지 기록에 남아 있지 않다.

## 2. Cilium CLI 설치

공식 stable.txt에서 CLI 버전을 읽고 CPU 아키텍처에 맞는 파일과 SHA-256 체크섬을 내려받았다.

```bash
CILIUM_CLI_VERSION=$(curl -s https://raw.githubusercontent.com/cilium/cilium-cli/main/stable.txt)
CLI_ARCH=amd64
if [ "$(uname -m)" = "aarch64" ]; then CLI_ARCH=arm64; fi
curl -L --fail --remote-name-all https://github.com/cilium/cilium-cli/releases/download/${CILIUM_CLI_VERSION}/cilium-linux-${CLI_ARCH}.tar.gz{,.sha256sum}
sha256sum --check cilium-linux-${CLI_ARCH}.tar.gz.sha256sum
sudo tar xzvfC cilium-linux-${CLI_ARCH}.tar.gz /usr/local/bin
rm cilium-linux-${CLI_ARCH}.tar.gz{,.sha256sum}
```

체크섬 검증을 통과했다.

```text
cilium-linux-amd64.tar.gz: OK
```

CLI 실행 파일을 `/usr/local/bin`에 설치했다. stable.txt에서 읽은 CLI 버전 문자열 자체는 출력에 없어 별도로 기록하지 않았다. CLI 버전과 클러스터에 설치할 Cilium 버전은 구분한다.

## 3. Cilium 설치

```bash
cilium install --version 1.20.5
```

```text
Using Cilium version 1.20.5
Auto-detected cluster name: kubernetes
Auto-detected kube-proxy has been installed
```

기존 kube-proxy가 감지됐다. 위 출력만으로 실제 IPAM 모드나 kube-proxy replacement 설정을 확정하지 않았다.

문서 예시에는 기존 unmanaged Pod를 재시작하는 로그가 있었지만 GKE 관련 구성요소도 포함돼 있었다. 실습 환경의 출력이 동일할 필요는 없으므로 실제 설치 상태를 조회했다.

## 4. 구성요소 상태 확인

```bash
cilium status --wait
```

| 항목 | 확인 결과 |
| --- | --- |
| Cilium | OK, DaemonSet Ready 1/1 |
| Operator | OK, Deployment Ready 1/1 |
| Envoy | OK, DaemonSet Ready 1/1 |
| Cluster Pods | 2/2 managed by Cilium |
| Helm chart version | 1.20.5 |
| Hubble Relay | disabled |
| ClusterMesh | disabled |

cilium, cilium-envoy, cilium-operator 컨테이너가 각각 Running 1개로 표시됐다. 이 단계에서 각 구성요소가 정상적으로 실행 중임을 확인했다. 실제 Pod 통신은 따로 테스트하기로 했다.

## 5. 통신 테스트의 스케줄링 실패

```bash
cilium connectivity test
```

테스트가 namespace, Service, Deployment 등을 생성한 뒤 `cilium-test-1/client`의 준비를 기다리다가 시간 초과됐다.

```text
only 0 of 1 replicas are available
Unschedulable: 0/1 nodes are available: 1 node(s) had untolerated taint(s).
Preemption is not helpful for scheduling.
```

테스트용 client Pod 스케줄링에 실패해 실제 통신을 검증하기 전에 테스트가 중단됐다. 로그에는 monitor aggregation 관련 안내와 Cilium이 없는 노드가 필요한 테스트를 생략한다는 메시지도 따로 나왔다.

## 6. 단일 노드 실습을 위한 control-plane taint 제거

앞선 노드 조회에서 `lab-cp01`에는 다음 taint가 있었다.

```text
node-role.kubernetes.io/control-plane:NoSchedule
```

일반 Pod에 이 taint에 대한 toleration이 없으면 Control Plane 노드에 스케줄링되지 않는다. 이번 실습에서는 VM 한 대에서 Control Plane과 워크로드를 함께 실행하므로 다음 명령으로 이 taint를 제거했다.

```bash
kubectl taint nodes lab-cp01 node-role.kubernetes.io/control-plane:NoSchedule-
```

명령 마지막의 `-`가 지정한 taint 제거를 뜻한다. 이번 단일 노드 실습에서는 Control Plane 역할을 유지하면서 일반 Pod도 배치할 수 있도록 스케줄링 제한을 해제했다.

시간 초과 로그에는 거부된 taint의 키가 표시되지 않았다. 앞서 조회한 control-plane taint와 단일 노드 구성을 근거로 조치했다.

## 7. 통신 테스트 재실행 결과

taint를 제거하고 다시 실행한 결과의 일부다.

```text
$ cilium connectivity test
ℹ️  Monitor aggregation detected, will skip some flow validation steps
ℹ️  Skipping tests that require a node Without Cilium
✨ [kubernetes] Deploying ccnp deployment...
[...]
✅ [cilium-test-1] All 79 tests (306 actions) successful, 59 tests skipped, 1 scenarios skipped.
```

12월 9일에 다시 실행한 테스트 79개(306 actions)는 모두 성공했다. 출력에는 실행 시각이 남아 있지 않다. 생략된 59개 테스트와 1개 시나리오는 성공한 테스트와 구분한다. 로그에는 monitor aggregation 때문에 일부 flow 검증을 건너뛰고 Cilium이 없는 노드가 필요한 테스트도 생략한다는 안내가 있다. 생략한 항목의 전체 목록은 따로 나오지 않았다.

## 후속 확인

[6편](/posts/kubeadm-06-kubeconfig/)에서 노드의 `Ready` 전환을 확인했다. Cilium이 실제로 사용한 IPAM 방식과 대역은 따로 조회하지 않았다.

[← 3편](/posts/kubeadm-03-init/) · [시리즈 목록](/archive/#kubeadm) · [5편 →](/posts/kubeadm-05-nginx/)
