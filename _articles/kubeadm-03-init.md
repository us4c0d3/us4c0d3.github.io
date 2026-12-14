---
type: Kubernetes
title: "kubeadm 설치 실습 3편: Kubernetes 패키지 설치와 클러스터 초기화"
description: "Kubernetes v1.37.3을 초기화하고 노드에 Pod CIDR이 할당된 뒤에도 CNI 구성 전에는 NotReady인 이유를 확인했다."
date: 2026-12-08 21:07:19 +0900
status: stable
tags: [kubernetes, kubeadm, kubelet, kubectl, pod-cidr, ubuntu]
---

> 이 시리즈의 호스트명과 접속 주소는 예시 값이다. 명령을 실행할 때는 실습 환경에 맞게 바꿔야 한다.

[2편](/posts/kubeadm-02-containerd/)에서 containerd 설치와 systemd cgroup 설정을 마쳤다. 이번에는 Kubernetes 패키지를 설치하고 `lab-cp01`의 Control Plane을 초기화했다. Pod 네트워크 대역을 지정해 다시 초기화했고 현재 노드에는 `10.244.0.0/24`가 할당되어 있다. CNI 설치 전이므로 노드 상태는 `NotReady`다.

진행 순서는 공식 [kubeadm 설치 문서](https://kubernetes.io/ko/docs/setup/production-environment/tools/kubeadm/install-kubeadm/)와 [클러스터 생성 문서](https://kubernetes.io/ko/docs/setup/production-environment/tools/kubeadm/create-cluster-kubeadm/)를 기준으로 삼았다.[^install-guide][^cluster-guide]

## 1. Kubernetes APT 저장소 등록

v1.37 저장소의 서명 키를 등록했다. 기존 키 파일이 있어 덮어쓰기 질문에 `y`를 입력했다.

```bash
curl -fsSL https://pkgs.k8s.io/core:/stable:/v1.37/deb/Release.key \
  | sudo gpg --dearmor -o /etc/apt/keyrings/kubernetes-apt-keyring.gpg
```

이어 APT 저장소를 등록했다.

```bash
echo 'deb [signed-by=/etc/apt/keyrings/kubernetes-apt-keyring.gpg] https://pkgs.k8s.io/core:/stable:/v1.37/deb/ /' \
  | sudo tee /etc/apt/sources.list.d/kubernetes.list
```

## 2. kubelet, kubeadm, kubectl 설치

```bash
sudo apt-get update
sudo apt-get install -y kubelet kubeadm kubectl
sudo apt-mark hold kubelet kubeadm kubectl
```

| 도구 | 역할 |
| --- | --- |
| kubeadm | Control Plane 초기화와 노드 합류 절차 수행 |
| kubelet | 노드에서 Pod 실행 상태 관리 |
| kubectl | API 서버에 요청을 보내 클러스터 조회·관리 |

세 패키지는 함께 설치했다. 일반 패키지 업그레이드 과정에서 Kubernetes 버전이 의도치 않게 변경되지 않도록 hold를 설정했다.

```text
kubelet set on hold.
kubeadm set on hold.
kubectl set on hold.
```

설치 후 QEMU 점검 결과가 나왔다. 오래된 하이퍼바이저 바이너리를 사용하는 VM 게스트가 없다는 안내였다. 이후 초기화 로그와 노드 조회에서 Kubernetes 및 kubelet 버전 `v1.37.3`을 확인했다. kubectl 클라이언트의 정확한 버전 출력은 따로 남아 있지 않다.

## 3. 초기화 전 kubectl 조회와 관리자 권한 오류

초기화 전 `kubectl cluster-info`를 실행했을 때 `localhost:8080` 연결 거부가 발생했다. kubectl 설치만으로 API 서버가 생성되지는 않는다. 이때는 접속할 클러스터의 kubeconfig도 아직 준비되지 않았다.

처음 실행한 `kubeadm init`은 관리자 권한 검사에서 중단됐다.

```text
[ERROR IsPrivilegedUser]: user is not running as root
```

이후 `sudo kubeadm init`으로 초기화를 다시 실행했다. 노드의 `CreationTimestamp`를 한국 시간으로 환산하면 21:07:19에 `lab-cp01`이 생성됐다. 21:08에 캡처한 화면에는 API 서버, 컨트롤러 매니저, 스케줄러의 정상 응답과 함께 초기화 성공 메시지가 나왔다.

```text
Your Kubernetes control-plane has initialized successfully!
```

## 4. 일반 사용자 kubeconfig 설정

일반 사용자 계정에서 kubectl을 사용하도록 초기화 결과의 안내에 따라 설정했다.

```bash
mkdir -p "$HOME/.kube"
sudo cp -i /etc/kubernetes/admin.conf "$HOME/.kube/config"
sudo chown "$(id -u):$(id -g)" "$HOME/.kube/config"
```

관리자 접속 정보가 담긴 kubeconfig를 사용자 홈에 복사했다. 이후 kubectl은 sudo 없이 실행했다. Linux의 일반 사용자 계정으로 실행하더라도 이 kubeconfig를 사용하면 클러스터에는 관리자 권한으로 접속한다.

```bash
kubectl cluster-info
kubectl get nodes
```

API 서버 주소 `https://192.0.2.10:6443`으로 연결됐고 노드는 `NotReady`로 표시됐다. `cluster-info`의 CoreDNS 서비스 주소 출력만으로 CoreDNS Pod가 정상 실행 중이라고 판단하지는 않았다.

## 5. NotReady 원인과 Pod 대역 확인

```bash
kubectl describe node lab-cp01
```

`Ready` 조건의 마지막 하트비트 시각은 21:11:40이었다. 이때 상태는 `False`였고 CNI가 아직 초기화되지 않았다는 메시지가 나왔다.

```text
container runtime network not ready: NetworkReady=false
reason:NetworkPluginNotReady
message:Network plugin returns error: cni plugin not initialized
```

노드의 Lease는 21:14:45에 갱신됐다. 메모리·디스크·PID 부족 조건은 모두 `False`였다. 런타임 버전은 `containerd://2.4.3`, kubelet 버전은 `v1.37.3`으로 확인됐다. 이 시점의 OS 표시는 Ubuntu 24.04.5 LTS, 커널은 `6.8.0-117-generic`이었다.

CNI 실행 파일 설치에 이어 실제 Pod 네트워크 구성이 필요했다. Flannel을 후보로 검토하면서 노드의 Pod CIDR과 kubeadm 설정을 조회했다.

```bash
kubectl get node lab-cp01 \
  -o custom-columns=NAME:.metadata.name,POD-CIDR:.spec.podCIDR

kubectl -n kube-system get configmap kubeadm-config \
  -o jsonpath='{.data.ClusterConfiguration}'
```

노드의 `POD-CIDR`은 `<none>`이었다. kubeadm 설정의 `networking`에는 `serviceSubnet: 10.96.0.0/12`만 있고 `podSubnet`은 없었다. 첫 초기화에서 Pod 대역 옵션을 생략한 상태였다.

### 대역을 분리한 이유

예시에서 VM 네트워크를 `192.0.2.0/24`로 표기했다. Flannel 기본 대역을 참고해 `10.244.0.0/16`을 지정했다. 이때는 CNI를 확정하기 전이었다.

| 용도 | 대역 |
| --- | --- |
| VM 네트워크 | 192.0.2.0/24 |
| Service 네트워크 | 10.96.0.0/12 |
| 클러스터 Pod 네트워크 | 10.244.0.0/16 |

이 세 대역은 서로 겹치지 않는다. Pod에 VM과 동일한 대역을 사용하면 IP 할당과 라우팅이 충돌할 수 있어 분리했다. 실제 환경에서는 연결된 다른 네트워크와도 대역이 겹치지 않는지 확인해야 한다.

## 6. Pod CIDR을 지정한 초기화

이후 초기화 로그에서 다음 명령으로 초기화에 성공한 것을 확인했다.

```bash
sudo kubeadm init --pod-network-cidr=10.244.0.0/16
```

```text
Your Kubernetes control-plane has initialized successfully!
```

로그에는 새 인증서 생성, kubeconfig 작성, Control Plane 구성요소의 정상 응답, CoreDNS 및 kube-proxy 리소스 적용이 기록됐다. 앞선 클러스터를 정리한 명령과 과정은 기록에 남아 있지 않다. 위 명령은 성공 로그에서 옮겼다. 이미 초기화된 클러스터에 이 명령을 그대로 반복 실행하지 않는다.

새로 생성된 인증 정보를 사용하도록 4절의 kubeconfig 복사 명령을 다시 실행했다. 기존 `$HOME/.kube/config`를 덮어쓸지 묻는 질문에 `y`를 입력한 것을 확인했다.

## 7. Pod CIDR 할당과 최종 노드 상태

Pod 대역을 다시 조회했다.

```text
NAME       POD-CIDR
lab-cp01   10.244.0.0/24
```

클러스터 전체 대역인 `10.244.0.0/16` 안에서 이 노드가 사용할 `/24` 대역이 할당됐다.

확인 도중 안내받은 custom-columns 명령에서 STATUS 항목에 `.status.conditions[-1].type`을 쓰니 `Ready`가 출력됐다. 여기서 `Ready`는 조건의 이름이다. 이 값으로 노드의 정상 여부를 판단하지 않고 `kubectl get nodes`로 실제 상태를 확인했다.

```bash
kubectl get nodes
```

```text
NAME       STATUS     ROLES           AGE   VERSION
lab-cp01   NotReady   control-plane   87s   v1.37.3
```

현재는 Control Plane 초기화와 노드의 Pod CIDR 할당까지 완료했다. CNI 설치 전이며 최종 조회 상태는 `NotReady`다. 이후 [4편](/posts/kubeadm-04-cilium/)에서 Cilium을 선택했다. 단일 노드에서 일반 워크로드를 실행하려면 control-plane의 NoSchedule taint 처리도 후속 단계에서 다룬다.

[^install-guide]: [kubeadm 설치하기](https://kubernetes.io/ko/docs/setup/production-environment/tools/kubeadm/install-kubeadm/).
[^cluster-guide]: [kubeadm으로 클러스터 생성하기](https://kubernetes.io/ko/docs/setup/production-environment/tools/kubeadm/create-cluster-kubeadm/).

[← 2편](/posts/kubeadm-02-containerd/) · [시리즈 목록](/archive/#kubeadm) · [4편 →](/posts/kubeadm-04-cilium/)
