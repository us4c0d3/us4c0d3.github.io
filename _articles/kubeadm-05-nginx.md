---
type: Kubernetes
title: "kubeadm 설치 실습 5편: nginx Pod 배포와 VM에서 HTTP 접속 확인"
description: "VM에서 nginx Pod IP와 Service의 ClusterIP로 각각 요청해 HTTP 200을 확인했다."
date: 2026-12-09 15:55:50 +0900
status: stable
tags: [kubernetes, nginx, pod, curl, kubeadm]
---

> 이 시리즈의 호스트명과 접속 주소는 예시 값이다. 명령을 실행할 때는 실습 환경에 맞게 바꿔야 한다.

[4편](/posts/kubeadm-04-cilium/)에서 Cilium으로 Pod 통신을 확인했다. 이번에는 같은 VM에서 nginx Pod에 직접 요청을 보내고 Service의 ClusterIP를 통해서도 같은 응답을 받을 수 있는지 확인했다.

## 1. nginx Pod YAML

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: nginx
  labels:
    app: nginx
spec:
  containers:
    - name: nginx
      image: nginx
      ports:
        - containerPort: 80

```
{: data-file="nginx.yaml"}

`image: nginx`는 태그를 생략했으므로 `latest`로 해석된다. `containerPort: 80`은 컨테이너가 사용하는 포트를 선언한다. 이 설정으로 VM 외부에 포트가 개방되지는 않는다.

## 2. Pod 생성 및 상태 확인

```bash
kubectl create -f nginx.yaml
kubectl get pods
```

```text
NAME    READY   STATUS    RESTARTS   AGE
nginx   1/1     Running   0          28s
```

컨테이너 한 개가 준비됐고 재시작 횟수는 0이었다.

## 3. VM에서 Pod IP로 HTTP 접속

Pod 주소는 직접 입력하지 않고 조회해서 사용한다. 아래 요청 예시는 셸의 일반적인 변수 표기로 정리했다.

```bash
POD_IP=$(kubectl get pod nginx -o jsonpath='{.status.podIP}')
curl -i "http://${POD_IP}"
```

Pod IP로 보낸 요청에 `HTTP/1.1 200 OK`가 돌아왔다. 응답의 `Date` 헤더에 찍힌 06:55:50 GMT는 한국 시간으로 15:55:50이다. 기본 페이지 제목은 `Welcome to nginx!`였다.

## 4. ClusterIP Service 생성

Service의 `selector`가 앞서 Pod에 지정한 `app: nginx` 라벨과 일치해야 한다.

```yaml
apiVersion: v1
kind: Service
metadata:
  name: nginx
spec:
  type: ClusterIP
  selector:
    app: nginx
  ports:
    - port: 80
      targetPort: 80

```
{: data-file="nginx-svc.yaml"}

```bash
kubectl create -f nginx-svc.yaml
kubectl get svc
```

```text
NAME         TYPE        CLUSTER-IP    EXTERNAL-IP   PORT(S)   AGE
kubernetes   ClusterIP   10.96.0.1     <none>        443/TCP   18h
nginx        ClusterIP   10.96.0.80    <none>        80/TCP    35s
```

## 5. Service 접속 결과

실습 로그에는 `SVC_IP`를 할당한 명령이 남아 있지 않다. 그래서 아래 예시에 현재 클러스터의 주소를 조회하는 줄을 추가했다.

```bash
SVC_IP=$(kubectl get svc nginx -o jsonpath='{.spec.clusterIP}')
curl -i "http://${SVC_IP}"
```

16:07:03(07:07:03 GMT)에는 Service를 통해서도 `HTTP/1.1 200 OK`와 nginx 기본 페이지를 받았다. 두 요청 모두 클러스터 노드 안에서 보냈다. [6편](/posts/kubeadm-06-kubeconfig/)에서는 로컬 PC에서 API 서버에 연결하고 포트 포워딩으로 nginx에 접속한다.

[← 4편](/posts/kubeadm-04-cilium/) · [시리즈 목록](/archive/#kubeadm) · [6편 →](/posts/kubeadm-06-kubeconfig/)
