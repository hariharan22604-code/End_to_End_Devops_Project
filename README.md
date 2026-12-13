# End-to-End DevOps CI/CD & Observability Platform on Amazon EKS

Automated end-to-end CI/CD delivery and observability for a containerized Node.js Express service (`nodejs-demo`) on **Amazon EKS** (`ap-south-1`), built with **Terraform**, **EKS Pod Identity**, **AWS Load Balancer Controller (ALB)**, **Helm**, **Docker**, **Amazon ECR**, **SonarQube**, **Jenkins**, **Prometheus**, **Grafana**, and **Blackbox Exporter**.

---

## End-to-End Architecture

```mermaid
flowchart TB
    Dev["Developer Push / Commit"] --> GH["GitHub Repository (main)"]
    GH --> Jenkins["Jenkins CI/CD Pipeline (10 Stages)"]

    subgraph CI["Local / Agent CI & Quality"]
        Jenkins --> BuildTest["Build, Lint & Unit Tests (npm ci, lint, test-coverage.js -> lcov.info)"]
        BuildTest --> Sonar["SonarQube Community + PostgreSQL 16 (Quality Gate)"]
        Sonar --> DockerBuild["Docker Build (node:22-alpine, non-root USER node)"]
        DockerBuild -->|"aws ecr get-login-password + ephemeral config.json"| ECR["Amazon ECR (IMMUTABLE tags, scanOnPush)"]
    end

    Jenkins -->|"AWS_PROFILE + ephemeral kubeconfig"| HelmDeploy["Helm Upgrade / Install (nodejs-demo)"]

    subgraph AWS["AWS VPC (10.20.0.0/16) - ap-south-1"]
        PublicSub["Public Subnets (2 AZs): NAT Gateway + Internet-Facing ALB"]
        PrivateSub["Private Subnets (2 AZs): EKS 1.37 (2x t3.medium AL2023)"]
        PublicSub -->|"HTTP :80 -> IP targets :3000"| PrivateSub

        subgraph EKS["Amazon EKS Cluster: nodejs-demo-eks"]
            KubeSys["kube-system: CoreDNS, eks-pod-identity-agent, AWS ALB Controller v3.7.1"]
            DemoNS["demo: nodejs-demo Pods (2/2, /health, /ready, /version) + ClusterIP :3000"]
            MonNS["monitoring (ClusterIP Private Only): Prometheus (7d emptyDir), Grafana, Alertmanager, kube-state-metrics, node-exporter, Blackbox Exporter"]
            KubeSys -->|"Provisions ALB via Pod Identity"| PublicSub
            MonNS -->|"Blackbox HTTP probe :3000 /health & /ready"| DemoNS
            MonNS -->|"Scrapes cAdvisor, kubelet, node-exporter & kube-state-metrics"| EKS
        end
    end

    HelmDeploy --> DemoNS
    User["End Users (HTTP ALB DNS)"] --> PublicSub
    Admin["Operator (kubectl port-forward)"] -->|"Private Tunnel"| MonNS
```

---

## Technology Stack

- **Application**: Node.js (`>= 20`), Express `^4.21.2` (`/` , `/health`, `/ready`, `/version`, `x-powered-by` disabled), native `node:test` + c8 LCOV coverage (`scripts/test-coverage.js`).
- **Containerization**: Multi-line minimal `node:22-alpine` [Dockerfile](Dockerfile) running as non-root `USER node` with `HEALTHCHECK`.
- **Infrastructure as Code**: Terraform (`>= 1.6.0`, tested with `v1.17.3 windows_amd64`), `hashicorp/aws v5.100.0`, `terraform-aws-modules/vpc/aws v5.21.0`, `terraform-aws-modules/eks/aws v20.37.2`.
- **Kubernetes & Ingress**: Amazon EKS `1.37` (`AL2023_x86_64_STANDARD`), **EKS Pod Identity** (`eks-pod-identity-agent`), **AWS Load Balancer Controller** (`v3.7.1`), **Helm** (`v4.3.3`).
- **Code Quality & CI/CD**: SonarQube Community (`26.12.0.136340` + `postgres:16` via Docker Compose), 10-stage cross-platform Declarative Pipeline ([Jenkinsfile](Jenkinsfile)).
- **Observability (Private `ClusterIP` Only)**: `kube-prometheus-stack` (`96.2.1` / Prometheus `v0.95.2` + Grafana `13.4.0` + Alertmanager + `kube-state-metrics` + `node-exporter`) and `prometheus-blackbox-exporter` (`12.1.1` / `v0.30.0`).

---

## Project Structure

```text
DevOps_Project/
├── app/
│   ├── app.js                            # Express app (/, /health, /ready, /version)
│   ├── app.test.js                       # Node:test suite covering endpoints & error paths
│   └── server.js                         # HTTP server lifecycle & graceful shutdown
├── helm/nodejs-demo/
│   ├── Chart.yaml                        # Application Helm chart metadata
│   ├── values.yaml                       # ALB Ingress (HTTP-first, optional ACM HTTPS)
│   └── templates/
│       ├── _helpers.tpl
│       ├── deployment.yaml
│       ├── hpa.yaml
│       ├── ingress.yaml
│       └── service.yaml
├── monitoring/
│   ├── blackbox-exporter-values.yaml     # Internal HTTP probing for /health and /ready
│   ├── grafana-dashboard-nodejs-demo.yaml# 13-panel EKS & nodejs-demo Grafana dashboard ConfigMap
│   └── kube-prometheus-stack-values.yaml # Private monitoring stack, 7d emptyDir retention & alert rules
├── scripts/
│   ├── test-coverage.js                  # Runs node:test with LCOV output at coverage/lcov.info
│   └── validate-local.sh                 # Local Node + Docker smoke validation script
├── sonarqube/
│   ├── .env.example                      # Template for SonarQube secrets (never commit .env)
│   └── docker-compose.yml                # SonarQube Community + PostgreSQL 16
├── terraform/
│   ├── main.tf                           # VPC, subnets, NAT GW, EKS 1.37, nodes, ECR
│   ├── outputs.tf                        # Cluster, VPC, ECR, and Pod Identity outputs
│   ├── pod_identity.tf                   # EKS Pod Identity role, policy & association for ALB Controller
│   ├── provider.tf                       # AWS provider & default resource tags
│   ├── terraform.tfvars.example          # Example input variables
│   ├── variables.tf                      # Input variable definitions & validation
│   └── versions.tf                       # Terraform & AWS provider constraints
├── .dockerignore
├── .env.example
├── .gitignore
├── Dockerfile
├── Jenkinsfile                           # 10-stage CI/CD pipeline (Windows & Linux compatible)
├── package.json
├── package-lock.json
└── sonar-project.properties
```

---

## Prerequisites

- **Local / CI Tools**: Node.js `>= 20`, npm, Git, Docker Desktop / Docker Engine + Compose, AWS CLI v2, `kubectl`, Helm `>= 3` (`v4.3.3` tested), Terraform `>= 1.6.0` (`v1.17.3 windows_amd64`), Java 21 (for Jenkins).
- **AWS Authentication**: IAM Identity Center (SSO) profile (e.g. `devops-project`) or IAM role / instance profile in `ap-south-1`. Never commit AWS access keys, SSO caches, `.env`, `.tfvars`, or `.tfstate` files.

---

## Deployment Guide

### 1. Local Application, Coverage & Container Validation

```bash
npm ci
npm run lint
npm test
docker build -t nodejs-demo:local .
docker run --rm -p 3000:3000 nodejs-demo:local
```

Verify `http://localhost:3000/`, `/health`, `/ready`, and `/version`. `npm test` runs [scripts/test-coverage.js](scripts/test-coverage.js) and generates `coverage/lcov.info` for SonarQube.

### 2. Local SonarQube Setup

```bash
cp sonarqube/.env.example sonarqube/.env
# Set a strong SONAR_DB_PASSWORD in sonarqube/.env (gitignored)
docker compose -f sonarqube/docker-compose.yml up -d
```

Sign in at `http://127.0.0.1:9000`, change the default admin password immediately, and store the analysis token in Jenkins Credential `sonarqube-token` (**Secret text**).

### 3. AWS Infrastructure Provisioning (Terraform)

1. Copy `terraform/terraform.tfvars.example` to `terraform/terraform.tfvars` (gitignored) and set:
   - `kubernetes_version = "1.37"`
   - `cluster_endpoint_public_access_cidrs = ["<YOUR_IPV4>/32"]` (never `0.0.0.0/0`)
2. Validate, plan, review, and apply:
   ```bash
   export AWS_PROFILE=devops-project
   terraform -chdir=terraform fmt -check -recursive
   terraform -chdir=terraform init
   terraform -chdir=terraform validate
   terraform -chdir=terraform plan -out=stage.tfplan
   terraform -chdir=terraform apply "stage.tfplan"
   ```

### 4. EKS Controllers & Application Deployment

```bash
aws eks update-kubeconfig --profile devops-project --region ap-south-1 --name nodejs-demo-eks

helm repo add eks https://aws.github.io/eks-charts
helm repo update

helm upgrade --install aws-load-balancer-controller eks/aws-load-balancer-controller \
  --namespace kube-system \
  --set clusterName=nodejs-demo-eks \
  --set serviceAccount.create=true \
  --set serviceAccount.name=aws-load-balancer-controller \
  --set region=ap-south-1 \
  --set vpcId=<VPC_ID> \
  --wait --timeout 5m

helm upgrade --install nodejs-demo helm/nodejs-demo \
  --namespace demo --create-namespace \
  --set image.repository=<ACCOUNT_ID>.dkr.ecr.ap-south-1.amazonaws.com/nodejs-demo \
  --set image.tag=<IMMUTABLE_TAG> \
  --wait --timeout 5m
```

Verify the ALB hostname with `kubectl get ingress -n demo` and check `http://<ALB_DNS>/health`, `/ready`, and `/version`. Optional HTTPS via ACM can be enabled by passing `--set ingress.https.enabled=true --set ingress.https.certificateArn=<ACM_ARN>`.

---

## Jenkins CI/CD Pipeline Stages

[Jenkinsfile](Jenkinsfile) provides build parameters `RUN_SONARQUBE` (`true`), `SONARQUBE_URL` (`http://127.0.0.1:9000`), and `AWS_PROFILE` (`devops-project`, leave blank on EC2 instance-profile agents) and runs 10 stages:

1. **Checkout**: Checks out `main`, configures Windows tool `PATH` entries when on Windows, computes `1.0.0-<shortSha>-b<buildNumber>`, and initializes `env.AWS_PROFILE` plus ephemeral workspace paths.
2. **Build**: Runs `node --version`, `npm --version`, `npm ci`, and `npm run lint`.
3. **Unit Testing**: Runs `npm test` (`scripts/test-coverage.js`) and verifies `coverage/lcov.info` exists before scanning.
4. **SonarQube Code Quality Analysis**: Runs `sonarsource/sonar-scanner-cli` against `SONARQUBE_URL` using Jenkins Credential `sonarqube-token` (`-Dsonar.qualitygate.wait=true`) and blocks downstream deployment if the Quality Gate fails.
5. **Docker Image Build**: Builds `nodejs-demo:<IMAGE_TAG>` using [Dockerfile](Dockerfile).
6. **AWS ECR Authentication**: Verifies STS identity (`aws sts get-caller-identity`) and writes an ephemeral Docker `config.json` per build (avoiding Windows `wincred` issues).
7. **ECR Image Push**: Tags and pushes the immutable tag to ECR and confirms digest registration via `aws ecr describe-images`.
8. **EKS Deployment using Helm**: Updates an ephemeral kubeconfig (`aws eks update-kubeconfig`), lints [helm/nodejs-demo](helm/nodejs-demo), and runs `helm upgrade --install --wait`.
9. **Deployment Verification**: Confirms `kubectl rollout status`, verifies pod/service/ingress status, and queries live `http://<ALB_HOST>/health` and `/version` (asserting exact deployed tag match).
10. **Final Pipeline Status & Cleanup**: Prints summary and removes ephemeral Docker config, kubeconfig, and workspace files in `post { always }`.

---

## Monitoring & Observability (Prometheus, Grafana & Blackbox Exporter)

Monitoring runs privately in namespace `monitoring` (`ClusterIP` services only — no public Ingress or LoadBalancer) using `emptyDir` storage (`7d` / `2GiB` cap) so it reuses the existing `2x t3.medium` nodes with zero additional EBS volumes.

### Installation

```bash
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm repo update

helm upgrade --install kube-prometheus-stack prometheus-community/kube-prometheus-stack \
  --version 96.2.1 \
  --namespace monitoring --create-namespace \
  -f monitoring/kube-prometheus-stack-values.yaml \
  --wait --timeout 10m

helm upgrade --install blackbox-exporter prometheus-community/prometheus-blackbox-exporter \
  --version 12.1.1 \
  --namespace monitoring \
  -f monitoring/blackbox-exporter-values.yaml \
  --wait --timeout 5m

kubectl apply -f monitoring/grafana-dashboard-nodejs-demo.yaml
```

### Dashboards & Alerts Included

- **Dashboards**: Built-in Kubernetes cluster, node, namespace, kubelet, and pod dashboards, plus the custom **EKS & nodejs-demo Health Overview** dashboard (`monitoring/grafana-dashboard-nodejs-demo.yaml`) covering Ready nodes, replica availability, `/health` & `/ready` synthetic HTTP probe status/latency, node & pod CPU/memory, and container restarts.
- **Custom Alert Rules (`eks-and-nodejs-demo-rules`)**:
  - `EksNodeNotReady`, `EksNodeHighCPU`, `EksNodeHighMemory`
  - `KubernetesPodCrashLooping`, `KubernetesPodContainerRestarted`, `NodejsDemoHighMemoryUsage`
  - `NodejsDemoDeploymentReplicasMismatch`, `NodejsDemoDeploymentUnavailable`
  - `NodejsDemoEndpointDown`, `NodejsDemoHighProbeLatency`

### Private Access to Grafana & Prometheus

```powershell
aws eks update-kubeconfig --region ap-south-1 --name nodejs-demo-eks --profile devops-project

# Decode Grafana admin password (username: admin)
[System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String((kubectl get secret -n monitoring kube-prometheus-stack-grafana -o jsonpath="{.data.admin-password}")))

# Open Grafana locally at http://127.0.0.1:3001
kubectl port-forward -n monitoring svc/kube-prometheus-stack-grafana 3001:80

# Optional: Open Prometheus UI at http://127.0.0.1:9090
kubectl port-forward -n monitoring svc/kube-prometheus-stack-prometheus 9090:9090
```

---

## Troubleshooting

| Symptom | Cause | Resolution |
| :--- | :--- | :--- |
| Jenkins fails with `powershell` or `node` not found | Missing directories in Windows Jenkins service `PATH` | [Jenkinsfile](Jenkinsfile) uses `bat` on Windows and prepends standard Node, Docker, AWS CLI, Git, and Helm paths in `Checkout`. |
| `aws sts get-caller-identity` fails inside Jenkins | Service account (`LocalSystem`) cannot see user SSO cache, or SSO session expired | Run Jenkins service under the configured user account, pass `AWS_PROFILE=devops-project`, and refresh `aws sso login --profile devops-project` before unattended builds. |
| `docker login` fails on Windows (`wincred` stub bad data) | Windows Credential Manager fails under service sessions | [Jenkinsfile](Jenkinsfile) streams `aws ecr get-login-password` into an ephemeral per-build `DOCKER_CONFIG` directory deleted in `post { always }`. |
| PersistentVolumeClaims stay `Pending` on EKS 1.37 | Default `gp2` StorageClass uses legacy `kubernetes.io/aws-ebs` without `aws-ebs-csi-driver` | Current monitoring uses `emptyDir` (`Option A`). To use PVCs later, add the `aws-ebs-csi-driver` EKS add-on + Pod Identity role in Terraform first. |
| `kubectl top nodes` reports `Metrics API not available` | `metrics-server` is not installed | Node and pod CPU/memory metrics are collected directly by Prometheus (`node-exporter` + `cAdvisor`/`kubelet`) and viewed in Grafana. |
| `terraform destroy` hangs on VPC/subnet deletion | ALB & target group created by Kubernetes Ingress still hold VPC ENIs | Always run `helm uninstall nodejs-demo -n demo` and `helm uninstall aws-load-balancer-controller -n kube-system` (wait for ALB deletion) before `terraform destroy`. |

---

## Safe Cleanup / Teardown

Destroy Kubernetes-managed AWS resources (the ALB and target group) **before** destroying Terraform infrastructure:

```bash
# 1. Remove application & monitoring workloads (deletes ALB cleanly)
helm uninstall nodejs-demo -n demo
helm uninstall blackbox-exporter -n monitoring
helm uninstall kube-prometheus-stack -n monitoring
kubectl delete namespace demo monitoring

# Wait until AWS ALB finishes deleting, then remove controller:
helm uninstall aws-load-balancer-controller -n kube-system

# 2. Delete pushed ECR images if not using force_delete, then destroy Terraform:
terraform -chdir=terraform destroy
```

Keep `terraform/terraform.tfstate` until all managed AWS resources are destroyed.
