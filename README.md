# End-to-End DevOps CI/CD Pipeline on Amazon EKS

Automated CI/CD delivery of a containerized Node.js Express service (`nodejs-demo`) onto **Amazon EKS** (`ap-south-1`) using **Terraform**, **EKS Pod Identity**, **AWS Load Balancer Controller (ALB)**, **Helm**, **Docker**, **Amazon ECR**, **SonarQube**, and **Jenkins**.

## Architecture

```text
Developer Push ──▶ GitHub (main) ──▶ Jenkins CI/CD (Windows / Linux)
                                          │
          ┌───────────────────────────────┴───────────────────────────────┐
          ▼                                                               ▼
   Build & Unit Tests                                         SonarQube + PostgreSQL 16
 (`npm ci`, `lint`, `test`)                                    (Code Quality & Gate)
          │                                                               │
          └───────────────────────────────┬───────────────────────────────┘
                                          ▼
                       Docker Image Build (`node:22-alpine`)
                                          │
                                          ▼
                   Amazon ECR (`IMMUTABLE` tags, `scan_on_push`)
                                          │
                                          ▼
                      Helm Upgrade/Install (`nodejs-demo`)
                                          │
                                          ▼
          Amazon EKS 1.37 (`AL2023_x86_64_STANDARD`, `t3.medium` x2)
       ┌────────────────────────────────────────────────────────────┐
       │ `kube-system`: `eks-pod-identity-agent` + ALB Controller   │
       │ `demo`: `nodejs-demo` Pods (`2/2`, non-root port 3000)     │
       └────────────────────────────────────────────────────────────┘
                                          │
                                          ▼
             Internet-Facing AWS ALB (HTTP-first; optional ACM HTTPS)
```

## Technology Stack

- **Application**: Node.js (`>= 20`), Express `^4.21.2` (`/`, `/health`, `/ready`, `/version`, `x-powered-by` disabled), built-in `node:test` suite.
- **Containerization**: Multi-stage-clean `node:22-alpine` [Dockerfile](Dockerfile) running as non-root `USER node` with `HEALTHCHECK`.
- **Infrastructure as Code**: Terraform (`>= 1.6.0`, tested with `v1.17.3` `windows_amd64`), `hashicorp/aws v5.100.0`, `terraform-aws-modules/vpc/aws v5.21.0`, `terraform-aws-modules/eks/aws v20.37.2`.
- **Kubernetes & Ingress**: Amazon EKS `1.37`, `AL2023_x86_64_STANDARD` nodes, **EKS Pod Identity** (`eks-pod-identity-agent`), **AWS Load Balancer Controller** (`v3.7.1`), **Helm** (`v4.3.3`).
- **Code Quality & CI/CD**: SonarQube Community (`sonarqube:community` + `postgres:16` via Docker Compose), Jenkins Declarative Pipeline ([Jenkinsfile](Jenkinsfile)).

## Project Structure

```text
DevOps_Project/
├── app/
│   ├── app.js                     # Express app (/, /health, /ready, /version)
│   ├── app.test.js                # Node test suite (4 endpoint tests)
│   └── server.js                  # HTTP server & graceful shutdown
├── helm/nodejs-demo/
│   ├── Chart.yaml                 # Helm chart metadata
│   ├── values.yaml                # ALB Ingress (HTTP-first, optional ACM HTTPS)
│   └── templates/
│       ├── _helpers.tpl
│       ├── deployment.yaml
│       ├── hpa.yaml
│       ├── ingress.yaml
│       └── service.yaml
├── scripts/
│   └── validate-local.sh          # Local Node + Docker smoke validation script
├── sonarqube/
│   ├── .env.example               # Template for SonarQube secrets (never commit .env)
│   └── docker-compose.yml         # SonarQube Community + PostgreSQL 16
├── terraform/
│   ├── main.tf                    # VPC, subnets, NAT GW, EKS 1.37, nodes, ECR
│   ├── outputs.tf                 # Cluster, VPC, ECR, and Pod Identity outputs
│   ├── pod_identity.tf            # EKS Pod Identity role, policy & association for ALB Controller
│   ├── provider.tf                # AWS provider + default resource tags
│   ├── terraform.tfvars.example   # Example input variables
│   ├── variables.tf               # Input variable definitions & validation
│   └── versions.tf                # Terraform & AWS provider constraints
├── .dockerignore
├── .env.example
├── .gitignore
├── Dockerfile
├── Jenkinsfile                    # Cross-platform 10-stage CI/CD pipeline
├── package.json
├── package-lock.json
└── sonar-project.properties
```

## Prerequisites

- **Local / CI Tools**: Node.js `>= 20`, npm, Git, Docker Engine / Docker Compose, AWS CLI v2, `kubectl`, Helm `>= 3` (`v4.3.3` tested), Terraform `>= 1.6.0` (`v1.17.3 windows_amd64` tested), Java 21 (for Jenkins).
- **AWS Account & Auth**: IAM Identity Center (SSO) profile (e.g. `devops-project`) or IAM role / instance profile in `ap-south-1`. Never commit AWS access keys, SSO tokens, `.env`, or `.tfstate` files.

## Local Validation

### 1. Application & Container
```bash
npm ci
npm run lint
npm test
docker build -t nodejs-demo:local .
docker run --rm -p 3000:3000 nodejs-demo:local
```
Verify `http://localhost:3000/`, `/health`, `/ready`, and `/version`.

### 2. SonarQube Local Analysis
```bash
cp sonarqube/.env.example sonarqube/.env
# Set a strong SONAR_DB_PASSWORD in sonarqube/.env (gitignored)
docker compose -f sonarqube/docker-compose.yml up -d
```
Rotate the default SonarQube `admin` password immediately at `http://127.0.0.1:9000`, generate an analysis token, and run `sonar-scanner` (or `sonarsource/sonar-scanner-cli`).

## Infrastructure Provisioning (Terraform)

1. Copy `terraform/terraform.tfvars.example` to `terraform/terraform.tfvars` (gitignored) and set:
   - `kubernetes_version` (e.g. `"1.37"` in `ap-south-1`)
   - `cluster_endpoint_public_access_cidrs` (`["<YOUR_IPV4>/32"]` — never `0.0.0.0/0`)
2. Validate and plan:
   ```bash
   export AWS_PROFILE=devops-project
   terraform -chdir=terraform fmt -check -recursive
   terraform -chdir=terraform init
   terraform -chdir=terraform validate
   terraform -chdir=terraform plan -out=stage.tfplan
   ```
3. Review all resources and estimated AWS costs before applying:
   ```bash
   terraform -chdir=terraform apply "stage.tfplan"
   ```

## EKS & Application Deployment

1. Configure `kubectl`:
   ```bash
   aws eks update-kubeconfig --profile devops-project --region ap-south-1 --name nodejs-demo-eks
   ```
2. Install **AWS Load Balancer Controller** in `kube-system` (bound automatically via EKS Pod Identity association):
   ```bash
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
   ```
3. Build, push an immutable tag to ECR, and deploy [helm/nodejs-demo](helm/nodejs-demo):
   ```bash
   helm upgrade --install nodejs-demo helm/nodejs-demo \
     --namespace demo --create-namespace \
     --set image.repository=<ACCOUNT_ID>.dkr.ecr.ap-south-1.amazonaws.com/nodejs-demo \
     --set image.tag=<IMMUTABLE_TAG> \
     --wait --timeout 5m
   ```
4. Verify Ingress ALB hostname (`kubectl get ingress -n demo`) and test `http://<ALB_DNS>/health` and `/version`. To enable optional ACM HTTPS later, pass `--set ingress.https.enabled=true --set ingress.https.certificateArn=<ACM_ARN>`.

## Jenkins CI/CD Pipeline

[Jenkinsfile](Jenkinsfile) implements 10 cross-platform stages (`Checkout`, `Build`, `Unit Testing`, `SonarQube Code Quality Analysis`, `Docker Image Build`, `AWS ECR Authentication`, `ECR Image Push`, `EKS Deployment using Helm`, `Deployment Verification`, `Final Pipeline Status`):
- **Security**: Uses Jenkins Credential `sonarqube-token` (Secret text) for SonarQube, ephemeral per-build Docker/kubeconfig files cleaned up in `post { always }`, and short-lived AWS credentials / IAM roles (never hardcoded access keys).
- **Important for Local Windows Jenkins (`127.0.0.1:8080`)**:
  - If Jenkins runs as Windows `LocalSystem`, configure the Jenkins service account or pass short-lived STS credentials in Jenkins Credentials so builds can reach ECR/EKS (interactive user SSO sessions expire and are not visible to `LocalSystem`).
  - GitHub.com webhooks (`https://<JENKINS_HOST>/github-webhook/`) require a publicly reachable HTTPS endpoint or tunnel if Jenkins is hosted locally.

## Cleanup / Teardown

Destroy Kubernetes Ingress resources first so AWS Load Balancer Controller deletes the ALB and target groups before Terraform removes the VPC:
```bash
helm uninstall nodejs-demo -n demo
helm uninstall aws-load-balancer-controller -n kube-system
# Delete ECR images if needed, then destroy Terraform infrastructure:
terraform -chdir=terraform destroy
```
Keep `terraform/terraform.tfstate` until all managed AWS resources are destroyed.
