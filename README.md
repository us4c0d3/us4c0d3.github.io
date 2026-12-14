# us4c0d3.github.io

인프라와 플랫폼 엔지니어링을 기록하는 Jekyll 블로그입니다. GitHub Pages가 `main` 브랜치의 루트(`/`)를 빌드합니다. 이 브랜치에 커밋하거나 PR을 병합하면 자동 배포됩니다. 배포 결과는 저장소의 **Actions → pages build and deployment**에서 확인할 수 있습니다.

## 글 작성

`_articles/제목.md`에 [OKF 0.2](https://raw.githubusercontent.com/GoogleCloudPlatform/knowledge-catalog/refs/heads/main/okf/SPEC.md) 형식으로 작성합니다. 예를 들어 `_articles/terraform-yaml.md`는 `/posts/terraform-yaml/`로 발행됩니다. 한글 파일명과 하위 폴더도 지원합니다. 날짜 접두사는 필요 없습니다.

```markdown
---
type: Playbook
title: Kubernetes 배포 점검
description: 롤아웃이 멈췄을 때 확인할 항목을 정리합니다.
tags: [Kubernetes, YAML]
status: stable
date: 2026-12-12
---

## 배포 상태 확인

본문을 작성합니다.
```

- **필수** 항목은 비어 있지 않은 문자열 `type`입니다. 글 상단에 표시됩니다. `title`을 생략하면 Jekyll이 파일명으로 제목을 만듭니다.
- `description`은 요약, `tags`는 글 목록 필터로 사용합니다. `status`는 생략하면 `stable`이며, `deprecated`는 이전 문서로 표시합니다.
- `status: draft`는 홈과 목록에서 제외하고 개별 페이지 내용을 비웁니다. HTML 파일까지 생성하지 않으려면 `published: false`도 지정하세요. 공개 저장소에 올린 원본은 누구나 읽을 수 있습니다.
- `index.md`와 `log.md`는 OKF 예약 파일입니다. 글 파일명으로 쓰지 않습니다. 버전 선언은 선택 사항이며 필요하면 `_articles/index.md`에만 `okf_version: "0.2"`를 넣습니다.
- 홈과 글 목록은 `date`가 최신인 글부터 표시합니다. 날짜 없는 글은 목록 뒤에 두고 날짜를 표시하지 않습니다. `generated.at`은 OKF 문서 생성 시각이므로 정렬에 쓰지 않습니다.
- 실습 글의 `date`에는 로그나 화면에서 처음 확인한 작업 시각을 한국 시간으로 적습니다. 예를 들어 `date: 2026-12-09 15:55:50 +0900`은 초 단위로 정렬하고 화면에는 분까지 표시합니다. 정확한 시각을 모르면 날짜만 적습니다. 여러 날에 걸친 글은 `practice_from`에 첫날, `date`에 마지막 날을 적으면 기간을 표시합니다.

## 코드 블록

일반 Markdown 코드 펜스에 언어를 적습니다. 파일명을 표시하려면 닫는 펜스 바로 다음 줄에 아래처럼 속성을 추가합니다.

````markdown
```yaml
replicas: 3
```
{: data-file="deployment.yaml"}
````

Rouge 3.30의 언어 식별자를 사용합니다. 예를 들어 `yaml`, `yml`, `terraform`, `tf`, `hcl`, `dockerfile`, `nginx`, `bash`, `powershell`, `json`, `toml`, `python`, `go`, `javascript`, `sql`을 지원합니다. 미지원 언어는 일반 코드로 표시합니다. Helm 등에서 Liquid 문법과 겹치는 중괄호를 그대로 보여 주려면 코드 펜스 바깥을 `{% raw %}`와 `{% endraw %}`로 감쌉니다.

Hack 3.3.0 글꼴은 [라이선스](assets/fonts/Hack-LICENSE.txt)와 함께 저장소에서 제공합니다. 테마를 바꿀 때는 본문에 `.prose`를 유지하고 `assets/code.css`, `assets/code.js`, `assets/fonts/`를 함께 연결합니다.

## 로컬 빌드

Ruby 3.3과 Bundler 2.5에서 확인했습니다. 저장소 루트에서 실행합니다.

```sh
bundle install
bundle exec jekyll build --safe
bundle exec jekyll serve --safe --port 4000
```

사이트는 `_site/`에 생성됩니다. GitHub Pages는 자체 내장 의존성을 사용합니다. 이 저장소는 Jekyll과 Rouge 버전을 Pages에 맞췄고 별도 배포 워크플로나 토큰을 요구하지 않습니다.
