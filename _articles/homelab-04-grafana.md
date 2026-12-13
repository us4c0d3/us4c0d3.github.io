---
type: Homelab
title: "홈랩 구축기 4편: Grafana의 No data를 추적해 K3s 설정 고치기"
description: "Prometheus에는 노드 네 대의 메트릭이 있었지만 Grafana에서는 up 쿼리조차 실패했다. Grafana Pod에서 출발한 DNS 요청이 어디서 막히는지 추적했다."
status: stable
tags: [homelab, k3s, grafana, prometheus, coredns, flannel, vxlan]
---

Grafana에 Kubernetes 대시보드를 불러왔다. 노드별 CPU와 메모리 사용량, 네트워크 트래픽, Pod 상태를 한눈에 보려고 고른 대시보드였다. 모든 패널에 똑같은 글자가 떴다.

```text
No data
```

처음엔 대시보드 템플릿이나 데이터 소스 변수를 의심했다. Grafana Explore에서 `up`을 실행해도 플러그인 오류가 났다.

```text
An error occurred within the plugin
```

## 1. 모니터링용 워커에 Grafana와 Prometheus 설치

[처음에 만든 워커](/posts/homelab-01-proxmox/)는 두 대였다. 모니터링을 설치할 때는 컨트롤 플레인 한 대에 워커 세 대가 붙어 있었다. 세 번째 워커가 사양도 네트워크 상태도 가장 좋았다. 거기에 Grafana와 Prometheus를 두기로 했다. 이 글에서는 그 워커를 `worker-c`라고 부른다.

| 노드 | 위치 | 아키텍처 | 용도 |
| --- | --- | --- | --- |
| `lab-cp` | OCI | ARM | K3s 컨트롤 플레인 |
| `worker-a`, `worker-b` | 집의 Proxmox VM | x86_64 | 워커 |
| `worker-c` | OCI | ARM | 모니터링용 워커 |

```bash
kubectl label node worker-c role=monitoring
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm repo update
kubectl create namespace monitoring
```

`kube-prometheus-stack`의 `values.yaml` 설정 예시에서 Grafana와 Prometheus의 노드 배치 부분만 추렸다.

```yaml
prometheus:
  prometheusSpec:
    nodeSelector:
      role: monitoring
grafana:
  nodeSelector:
    role: monitoring
```
{: data-file="values.yaml"}

```bash
helm install kube-prometheus-stack prometheus-community/kube-prometheus-stack \
  -n monitoring -f values.yaml
kubectl -n monitoring get pods -o wide
```

외부 접속용으로 Grafana와 Prometheus의 Service를 각각 `NodePort`로 열었다. 컨트롤 플레인에서 실행 중이던 Cloudflare Tunnel을 각 NodePort에 연결했다.

## 2. Prometheus에는 네 대가 다 보였다

Grafana에서 쿼리가 실패해 Prometheus UI에서 직접 노드 정보와 CPU 메트릭을 조회했다.

```promql
count by (node) (kube_node_info)
```

```promql
count by (instance) (node_cpu_seconds_total)
```

첫 쿼리에는 컨트롤 플레인과 워커 세 대가 나왔다. 두 번째 쿼리에도 인스턴스 네 개가 잡혔다. 적어도 지금 보려는 노드 메트릭은 수집되고 있었다.

Grafana에서 Prometheus 데이터 소스의 연결을 테스트하니 DNS 조회가 시간 초과로 실패했다. 아래 로그의 서비스 이름은 예시다.

```text
dial tcp: lookup prometheus.monitoring.svc: i/o timeout
```

## 3. CoreDNS Pod의 IP로 직접 물어봐도 응답이 없었다

Grafana Pod 안에서 `/etc/resolv.conf`를 열어 봤다. `nameserver`에는 `kube-dns`의 ClusterIP가 있었고 검색 도메인도 들어 있었다. 클러스터에 기본으로 있는 `kubernetes` 서비스 이름을 조회했다.

```text
$ nslookup kubernetes.default.svc
connection timed out; no servers could be reached
```

DNS 서버가 어디에 떠 있는지 확인했다.

```bash
kubectl -n kube-system get svc kube-dns -o wide
kubectl -n kube-system get pod -l k8s-app=kube-dns -o wide
kubectl -n monitoring get pod -l app.kubernetes.io/name=grafana -o wide
```

Grafana는 `worker-c`에, CoreDNS는 컨트롤 플레인에 있었다. 이번엔 Grafana Pod 안에서 DNS 서버로 CoreDNS Pod의 IP(`COREDNS_POD_IP`)를 직접 지정했다.

```bash
nslookup kubernetes.default.svc "$COREDNS_POD_IP"
```

이번에도 응답이 없었다. `worker-c`의 Grafana Pod에서 컨트롤 플레인의 CoreDNS Pod까지 통신이 안 되는 상태였다.

## 4. 노드까지 도착한 패킷은 어디로 갔나

`worker-c`에서 다른 노드의 Pod 대역으로 가는 경로를 확인했다. `CONTROL_PLANE_IP`에는 컨트롤 플레인의 Tailscale IP를 넣었다.

```bash
ip route
ip addr show flannel.1
bridge fdb show dev flannel.1
tailscale ping "$CONTROL_PLANE_IP"
```

다른 노드의 Pod 대역으로 가는 경로는 `flannel.1`을 거쳤다. Flannel은 Pod가 보낸 패킷을 VXLAN으로 감싸 상대 노드의 Tailscale IP로 보내고 있었다. 컨트롤 플레인의 Tailscale IP로 보낸 ping에도 응답이 왔다.

컨트롤 플레인에서 VXLAN 패킷을 잡아 보기로 했다.

```bash
sudo tcpdump -ni any udp port 8472
```

캡처를 켜 둔 채 Grafana Pod에서 CoreDNS Pod IP로 ping을 세 번 보냈다. 컨트롤 플레인의 `tcpdump`에는 UDP 8472 패킷이 찍혔다. 정작 ping을 보낸 쪽의 결과는 이랬다.

```text
3 packets transmitted, 0 packets received, 100% packet loss
```

컨트롤 플레인에서 VXLAN 인터페이스를 확인했다.

```text
$ ip -d link show flannel.1
Device "flannel.1" does not exist.
```

`worker-c`에 있던 `flannel.1`이 컨트롤 플레인에는 없었다.

## 5. K3s가 정상 종료를 반복하고 있었다

`/run/flannel/subnet.env`에는 서브넷과 MTU 값까지 들어 있었다. OCI ARM 이미지에 VXLAN 커널 모듈이 빠졌나 싶어 `modinfo vxlan`과 `modprobe vxlan`도 확인했다. 모듈을 불러오는 데는 문제가 없었다.

K3s 로그에서는 Flannel이 인터페이스를 찾지 못했다는 메시지가 보였다.

```text
vxlan_network.go:167] external interface  not found, retrying in 30s
```

```bash
sudo systemctl status k3s --no-pager
sudo systemctl cat k3s
```

```text
Active: activating (auto-restart)
Main PID: exited, status=0/SUCCESS
```

K3s 프로세스가 종료 코드 0으로 끝날 때마다 systemd가 다시 띄우고 있었다.

직접 수정했던 `k3s.service`를 열어 보니 `ExecStart`에 노드 IP와 Flannel 인터페이스를 여러 줄로 적어 두고 마지막 줄까지 역슬래시를 붙여 놨다. 같은 설정이 `/etc/rancher/k3s/config.yaml`에도 있었다.

## 6. 서비스 파일을 정리하고 다시 조회하기

서비스 파일을 백업하고 네트워크 옵션은 `config.yaml` 한 곳에 남겼다. 아래 IP는 예시다. 실제로는 컨트롤 플레인의 Tailscale IP를 두 곳에 넣었다.

```yaml
node-ip: 192.0.2.10
advertise-address: 192.0.2.10
flannel-iface: tailscale0
flannel-backend: vxlan
```
{: data-file="/etc/rancher/k3s/config.yaml"}

서비스 파일에서 `ExecStart` 부분을 한 줄로 되돌렸다.

```ini
ExecStart=/usr/local/bin/k3s server
```

```bash
sudo systemctl daemon-reload
sudo systemctl restart k3s
sudo systemctl status k3s --no-pager
ip -d link show flannel.1
```

이번엔 컨트롤 플레인에도 `flannel.1`이 생겼다. 출력에 `dev tailscale0`과 `dstport 8472`가 보였다.

Grafana Pod에서 짧은 이름으로 다시 조회했을 때 처음에는 `NXDOMAIN`이 나왔다. 그래도 DNS 서버에서 응답이 왔고 이전의 타임아웃은 사라졌다.

Grafana에서 기존 주소 그대로 Prometheus 데이터 소스가 정상 동작했고 대시보드에도 데이터가 표시됐다.

[← 3편](/posts/homelab-03-k3s/) · [시리즈 목록](/archive/#homelab)
