---
title: Terraform에서 YAML 설정 읽기
type: Infrastructure as Code
date: 2026-12-12
status: stable
tags: [Terraform, YAML, IaC]
description: 환경별 설정을 YAML로 분리하고 Terraform의 yamldecode 함수로 불러옵니다.
image: /assets/infra.svg
---

## YAML 설정 파일 작성하기

먼저 `main.tf`와 같은 디렉터리에 `config.yaml`을 만듭니다. 개발 환경과 운영 환경에서 서로 다른 인스턴스 유형과 개수를 사용하도록 설정합니다.

```yaml
environments:
  dev:
    instance_type: t3.micro
    instance_count: 1
  prod:
    instance_type: t3.large
    instance_count: 3
```
{: data-file="config.yaml"}

## Terraform에서 불러오기

`file()`로 파일 내용을 읽고 `yamldecode()`로 Terraform 값으로 변환합니다. `path.module`을 기준으로 경로를 지정하면 모듈을 호출하는 위치가 바뀌어도 같은 파일을 읽습니다.

```terraform
variable "environment" {
  type    = string
  default = "dev"
}

locals {
  config = yamldecode(file("${path.module}/config.yaml"))
  env    = local.config.environments[var.environment]
}

output "instance_count" {
  value = local.env.instance_count
}
```
{: data-file="main.tf"}

## 실행 결과 확인하기

두 파일을 저장한 디렉터리에서 아래 명령을 실행합니다. 이 예제는 출력값만 계산하므로 클라우드 계정이나 인증 정보가 필요하지 않습니다.

```bash
terraform init
terraform plan
terraform plan -var="environment=prod"
```

기본값인 `dev`에서는 `instance_count`가 **1**, `prod`에서는 **3**으로 표시됩니다. YAML에 없는 환경을 지정하면 인덱스 오류가 발생합니다.
