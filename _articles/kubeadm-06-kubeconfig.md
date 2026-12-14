---
type: Kubernetes
title: "kubeadm 설치 실습 6편: 로컬 kubeconfig 연결과 FIP 인증서 SAN 추가"
description: "API 서버 인증서 SAN에 FIP를 추가했다. 로컬에서 Ready 노드를 조회하고 포트 포워딩으로 nginx의 HTTP 200 응답을 받았다."
date: 2026-12-09 16:30:02 +0900
status: stable
tags: [kubernetes, kubeadm, kubeconfig, certificates, san, floating-ip, port-forward]
---

> 이 시리즈의 호스트명과 접속 주소는 예시 값이다. 명령을 실행할 때는 실습 환경에 맞게 바꿔야 한다.

[5편](/posts/kubeadm-05-nginx/)에서 VM 내부의 Pod·Service HTTP 접속을 확인했다. 이번에는 kubeconfig를 로컬 PC로 가져와 API 서버에 연결했다. 사설 IP로 연결할 때 시간 초과가 발생해 플로팅 IP(FIP)로 바꿨다. TCP 연결은 됐지만 API 서버 인증서의 SAN에 FIP가 빠져 있어 FIP를 추가한 뒤 인증서를 재발급했다. 로컬에서 `lab-cp01`의 `Ready` 상태를 조회하고 nginx Service로 포트 포워딩한 뒤 `localhost:8080`에서 HTTP 200 응답을 확인했다.

아래 예시에서 `lab-cp01`은 실습 VM의 SSH 별칭이자 노드 이름이다. 로컬에서는 별도 kubeconfig를 사용했다.

## 1. SSH alias로 kubeconfig 복사

기존에 `kubeadm init`이 생성한 관리자 kubeconfig를 사용했다. VM의 `~/.kube/config`는 앞서 `/etc/kubernetes/admin.conf`에서 복사한 파일이다. SSH config의 `lab-cp01` 별칭을 scp에도 사용했다.

```bash
scp lab-cp01:~/.kube/config ~/.kube/k8s-demo.yaml
kubectl --kubeconfig ~/.kube/k8s-demo.yaml get nodes
```

기존 다른 클러스터의 설정에 병합하지 않고 `--kubeconfig`로 별도 파일을 지정했다.

## 2. 사설 IP 접속 시간 초과

kubeconfig에는 VM의 사설 IP `192.0.2.10:6443`이 들어 있었다. kubectl이 파일을 읽는 데는 문제가 없었다. 이 주소로 접속할 때 16:30:02에 첫 시간 초과 오류가 났다. 재시도한 로그에도 16:30:57부터 16:32:57까지 같은 오류가 다섯 번 남았다.

```text
kubectl --kubeconfig ~/.kube/k8s-demo.yaml get nodes
Unable to connect to the server: dial tcp 192.0.2.10:6443: i/o timeout
```

kubeconfig에는 실행 권한이 필요하지 않다. 이번 시간 초과도 파일 실행 권한과는 무관했다. SSH 키는 SSH 접속에 사용하고 kubectl은 kubeconfig에 들어 있는 클라이언트 인증서·키와 CA 정보를 사용한다.

## 3. 보안 그룹과 실제 접속 주소 확인

TCP 6443 접근 규칙을 확인한 뒤에도 로컬에서 VM의 사설 IP로 연결할 수 없었다. 두 주소에 각각 연결을 시도했다.

```text
nc -zv -w 3 192.0.2.10 6443

nc: connectx to 192.0.2.10 port 6443 (tcp) failed: Operation timed out
```

접속 주소를 확인해 보니 SSH는 VM에 할당된 FIP를, kubectl은 사설 IP를 사용하고 있었다.

FIP로 같은 포트에 연결을 시도하니 성공했다.

```text
nc -zv -w 3 203.0.113.10 6443

Connection to 203.0.113.10 port 6443 [tcp/sun-sr-https] succeeded!
```

| 주소 | 역할 | 로컬에서 확인한 결과 |
| --- | --- | --- |
| 192.0.2.10 | VM 사설 IP | TCP 6443 timeout |
| 203.0.113.10 | VM FIP | TCP 6443 연결 성공 |

API 서버 접근은 필요한 관리용 출발지로 제한한다.

## 4. kubeconfig server 변경과 인증서 오류

로컬 kubeconfig의 server를 다음 주소로 변경했다.

```yaml
server: https://203.0.113.10:6443
```

16:53:27에 FIP로 접속했을 때는 TCP 연결이 됐다. 이어서 TLS 인증서 검증에서 오류가 났다.

```text
kubectl --kubeconfig ~/.kube/k8s-demo.yaml get nodes
Unable to connect to the server: tls: failed to verify certificate: x509: certificate is valid for 10.96.0.1, 192.0.2.10, not 203.0.113.10
```

이는 인증서 만료나 부재가 아니라 **접속 주소와 인증서 SAN의 불일치**였다. kubeconfig의 CA·사용자 인증 정보를 새로 발급하기보다 기존 클러스터 CA를 유지하며 API 서버 인증서 SAN에 FIP를 추가하기로 했다. kubectl proxy나 SSH 터널을 사용한 결과는 이번 실습에 포함되지 않는다.

관련 공식 문서는 kubeadm 인증서 관리, APIServer의 certSANs 설정, apiserver 인증서 생성 명령이다. `kubeadm certs renew`는 기존 인증서의 SAN을 재사용하므로 이번에는 수정한 설정을 사용해 인증서를 생성했다.[^certs][^config-api][^cert-phase]

## 5. 기존 SAN 확인 및 설정 수정

VM에서 실제 인증서의 SAN을 확인했다.

```text
sudo openssl x509 \
  -in /etc/kubernetes/pki/apiserver.crt \
  -noout -ext subjectAltName
X509v3 Subject Alternative Name:
    DNS:lab-cp01, DNS:kubernetes, DNS:kubernetes.default, DNS:kubernetes.default.svc, DNS:kubernetes.default.svc.cluster.local, IP Address:10.96.0.1, IP Address:192.0.2.10
```

`kubeadm config print init-defaults`도 조회했다. 이 명령에서 출력하는 주소와 노드 이름은 기본 템플릿의 예시 값이다. `apiServer: {}`는 별도 설정이 없다는 뜻이다. 인증서의 기본 SAN은 노드 이름·advertise 주소·Service IP·DNS 도메인에서 생성된다.

현재 클러스터에서 추출한 `kubeadm-cert-config.yaml`에 기존 SAN과 FIP를 넣었다. 아래는 예시 주소로 바꾼 설정이다. 실제 클러스터에 적용할 때는 기존 SAN과 네트워크 설정을 기준으로 수정한다.

```yaml
apiServer:
  certSANs:
    - "lab-cp01"
    - "kubernetes"
    - "kubernetes.default"
    - "kubernetes.default.svc"
    - "kubernetes.default.svc.cluster.local"
    - "10.96.0.1"
    - "192.0.2.10"
    - "203.0.113.10"
apiVersion: kubeadm.k8s.io/v1beta4
caCertificateValidityPeriod: 87600h0m0s
certificateValidityPeriod: 8760h0m0s
certificatesDir: /etc/kubernetes/pki
clusterName: kubernetes
controllerManager: {}
dns: {}
encryptionAlgorithm: RSA-2048
etcd:
  local:
    dataDir: /var/lib/etcd
imageRepository: registry.k8s.io
kind: ClusterConfiguration
kubernetesVersion: v1.37.3
networking:
  dnsDomain: cluster.local
  podSubnet: 10.244.0.0/16
  serviceSubnet: 10.96.0.0/12
proxy: {}
scheduler: {}
```

설정 형식을 검증했다.

```text
sudo kubeadm config validate --config="$HOME/kubeadm-cert-config.yaml"
ok
```

## 6. API 서버 인증서 백업 및 재발급

kubeadm은 기존 인증서·키가 있으면 그대로 재사용한다. 그래서 기존 인증서·키를 백업 디렉터리로 옮긴 뒤 새로 생성했다. CA 인증서·키는 유지했다.

```text
CERT_BACKUP="/etc/kubernetes/pki-backup-$(date +%Y%m%d-%H%M%S)"
sudo mkdir -m 700 "$CERT_BACKUP"

sudo mv /etc/kubernetes/pki/apiserver.crt "$CERT_BACKUP/"
sudo mv /etc/kubernetes/pki/apiserver.key "$CERT_BACKUP/"
sudo kubeadm init phase certs apiserver \
  --config="$HOME/kubeadm-cert-config.yaml"
[certs] Generating "apiserver" certificate and key
[certs] apiserver serving cert is signed for DNS names [lab-cp01 kubernetes kubernetes.default kubernetes.default.svc kubernetes.default.svc.cluster.local] and IPs [10.96.0.1 192.0.2.10 203.0.113.10]
sudo openssl x509 \
  -in /etc/kubernetes/pki/apiserver.crt \
  -noout -ext subjectAltName
X509v3 Subject Alternative Name:
    DNS:lab-cp01, DNS:kubernetes, DNS:kubernetes.default, DNS:kubernetes.default.svc, DNS:kubernetes.default.svc.cluster.local, IP Address:10.96.0.1, IP Address:192.0.2.10, IP Address:203.0.113.10
```

기존 SAN 목록에 FIP `203.0.113.10`이 추가된 것을 확인했다.

## 7. 로컬에서 노드 조회 성공

```text
kubectl --kubeconfig ~/.kube/k8s-demo.yaml get nodes
NAME       STATUS   ROLES           AGE   VERSION
lab-cp01   Ready    control-plane   25h   v1.37.3
```

로컬 kubeconfig의 server를 FIP로 설정한 뒤 TLS 검증 우회 옵션 없이 노드 조회에 성공했다. 최종 상태는 `Ready`다. 이후 API 서버를 직접 재시작했는지는 기록에 남아 있지 않다.

## 8. 로컬 포트 포워딩으로 nginx 접속

로컬에서 포트 포워딩을 실행했다.

```text
kubectl --kubeconfig ~/.kube/k8s-demo.yaml port-forward svc/nginx 8080:80
Forwarding from 127.0.0.1:8080 -> 80
Forwarding from [::1]:8080 -> 80
Handling connection for 8080
```

로컬의 다른 터미널에서 HTTP 요청을 보냈다. 응답에서 상태 코드와 본문 제목을 확인했다.

```text
curl -i "http://localhost:8080"
HTTP/1.1 200 OK
```

22:39:27에 로컬에서 HTTP 200 응답을 받았다. 응답의 `Date` 헤더에 찍힌 13:39:27 GMT를 한국 시간으로 바꾸면 Mac 화면에 표시된 시각과 일치한다. HTML 제목은 `Welcome to nginx!`였다.

`port-forward svc/nginx`는 Service가 선택하는 Pod를 찾아 API 서버를 통한 포트 포워딩 연결을 만든다. 로컬 PC에서 ClusterIP로 직접 접근하는 경로가 생기지는 않는다. 이 명령이 실행되는 동안 로컬 8080 포트로 접근한다.

## 완료 범위와 기록 한계

- 로컬 kubeconfig 파일 복사 및 FIP 주소 설정
- 사설 IP timeout과 FIP 인증서 SAN 불일치 구분
- 기존 SAN 보존 및 FIP 추가, API 서버 인증서 재발급
- 로컬 노드 Ready 조회와 nginx 포트 포워딩 HTTP 200 확인

기존 로컬 kubeconfig와 병합하지 않고 별도 파일을 지정했다. 수정한 설정을 클러스터의 kubeadm ConfigMap에 저장했는지는 확인하지 않았다.

[^certs]: [kubeadm 인증서 관리](https://kubernetes.io/docs/tasks/administer-cluster/kubeadm/kubeadm-certs/).
[^config-api]: [kubeadm APIServer 설정](https://kubernetes.io/docs/reference/config-api/kubeadm-config.v1beta4/#APIServer).
[^cert-phase]: [apiserver 인증서 생성 명령](https://kubernetes.io/docs/reference/setup-tools/kubeadm/generated/kubeadm_init/kubeadm_init_phase_certs_apiserver/).

[← 5편](/posts/kubeadm-05-nginx/) · [시리즈 목록](/archive/#kubeadm)
