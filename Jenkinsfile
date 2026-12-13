pipeline {
    agent any

    options {
        timestamps()
        disableConcurrentBuilds()
        buildDiscarder(logRotator(numToKeepStr: '20'))
        timeout(time: 30, unit: 'MINUTES')
    }

    parameters {
        booleanParam(
            name: 'RUN_SONARQUBE',
            defaultValue: true,
            description: 'Run SonarQube code quality analysis (requires local SonarQube and Jenkins credential sonarqube-token).'
        )
        string(
            name: 'SONARQUBE_URL',
            defaultValue: 'http://127.0.0.1:9000',
            description: 'SonarQube URL reachable from the Jenkins agent.'
        )
    }

    environment {
        AWS_DEFAULT_REGION = 'ap-south-1'
        AWS_REGION         = 'ap-south-1'
        ECR_REPOSITORY     = 'nodejs-demo'
        EKS_CLUSTER_NAME   = 'nodejs-demo-eks'
        K8S_NAMESPACE      = 'demo'
        HELM_RELEASE       = 'nodejs-demo'
        HELM_CHART         = 'helm/nodejs-demo'
        HELM_WIN_FALLBACK  = 'C:\\Users\\Hariharan R\\AppData\\Local\\Microsoft\\WinGet\\Packages\\Helm.Helm_Microsoft.Winget.Source_8wekyb3d8bbwe\\windows-amd64\\helm.exe'
        DEPLOY_BRANCH_ONLY = 'main'
    }

    stages {
        stage('Checkout') {
            steps {
                checkout scm
                script {
                    def shortSha = ''
                    if (isUnix()) {
                        shortSha = sh(script: 'git rev-parse --short=12 HEAD', returnStdout: true).trim()
                    } else {
                        shortSha = bat(script: '@git rev-parse --short=12 HEAD', returnStdout: true).trim()
                    }
                    env.GIT_SHORT_SHA = shortSha
                    env.IMAGE_TAG = "1.0.0-${shortSha}-b${env.BUILD_NUMBER}"
                    env.EPHEMERAL_DOCKER_CFG = "${env.WORKSPACE}\\.tmp-docker-cfg-${env.BUILD_NUMBER}"
                    env.EPHEMERAL_KUBECONFIG = "${env.WORKSPACE}\\.tmp-kubeconfig-${env.BUILD_NUMBER}"
                    echo "Checked out commit ${env.GIT_SHORT_SHA}; immutable image tag = ${env.IMAGE_TAG}"
                }
            }
        }

        stage('Build') {
            steps {
                script {
                    if (isUnix()) {
                        sh '''#!/usr/bin/env bash
                            set -euo pipefail
                            node --version
                            npm --version
                            npm ci
                            npm run lint
                        '''
                    } else {
                        bat '''
                            @echo off
                            node --version || exit /b 1
                            call npm --version || exit /b 1
                            call npm ci || exit /b 1
                            call npm run lint || exit /b 1
                        '''
                    }
                }
            }
        }

        stage('Unit Testing') {
            steps {
                script {
                    if (isUnix()) {
                        sh '''#!/usr/bin/env bash
                            set -euo pipefail
                            npm test
                        '''
                    } else {
                        bat '''
                            @echo off
                            call npm test || exit /b 1
                        '''
                    }
                }
            }
        }

        stage('SonarQube Code Quality Analysis') {
            when {
                expression { return params.RUN_SONARQUBE }
            }
            steps {
                withCredentials([string(credentialsId: 'sonarqube-token', variable: 'SONAR_TOKEN')]) {
                    script {
                        if (isUnix()) {
                            sh '''#!/usr/bin/env bash
                                set -euo pipefail
                                docker run --rm --network sonarqube_sonar-network \
                                  -e SONAR_HOST_URL="http://sonarqube:9000" \
                                  -e SONAR_TOKEN="$SONAR_TOKEN" \
                                  -v "${WORKSPACE}:/usr/src" -w /usr/src \
                                  sonarsource/sonar-scanner-cli:latest \
                                  -Dsonar.qualitygate.wait=true
                            '''
                        } else {
                            powershell '''
                                $ErrorActionPreference = 'Stop'
                                docker run --rm --network sonarqube_sonar-network `
                                  -e SONAR_HOST_URL="http://sonarqube:9000" `
                                  -e "SONAR_TOKEN=$env:SONAR_TOKEN" `
                                  -v "${env:WORKSPACE}:/usr/src" -w /usr/src `
                                  sonarsource/sonar-scanner-cli:latest `
                                  "-Dsonar.qualitygate.wait=true"
                                if ($LASTEXITCODE -ne 0) { throw "SonarQube analysis or quality gate failed." }
                            '''
                        }
                    }
                }
            }
        }

        stage('Docker Image Build') {
            steps {
                script {
                    if (isUnix()) {
                        sh '''#!/usr/bin/env bash
                            set -euo pipefail
                            docker build --pull \
                              --label "org.opencontainers.image.revision=${GIT_SHORT_SHA}" \
                              -t "${ECR_REPOSITORY}:${IMAGE_TAG}" .
                        '''
                    } else {
                        bat '''
                            @echo off
                            docker build --pull ^
                              --label "org.opencontainers.image.revision=%GIT_SHORT_SHA%" ^
                              -t "%ECR_REPOSITORY%:%IMAGE_TAG%" . || exit /b 1
                        '''
                    }
                }
            }
        }

        stage('AWS ECR Authentication') {
            when {
                anyOf {
                    branch 'main'
                    expression { return (env.GIT_BRANCH == 'origin/main' || env.GIT_BRANCH == 'main' || !env.GIT_BRANCH) }
                }
            }
            steps {
                script {
                    if (isUnix()) {
                        sh '''#!/usr/bin/env bash
                            set -euo pipefail
                            ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
                            ECR_REGISTRY="${ACCOUNT_ID}.dkr.ecr.${AWS_DEFAULT_REGION}.amazonaws.com"
                            echo "${ECR_REGISTRY}/${ECR_REPOSITORY}" > ecr-image-uri.txt
                            aws ecr get-login-password --region "$AWS_DEFAULT_REGION" | \
                              docker login --username AWS --password-stdin "$ECR_REGISTRY"
                        '''
                    } else {
                        powershell '''
                            $ErrorActionPreference = 'Stop'
                            $identity = aws sts get-caller-identity --output json 2>$null
                            if ($LASTEXITCODE -ne 0 -or -not $identity) {
                                throw "AWS authentication failed or SSO session expired. Provide valid short-lived AWS credentials or refresh SSO."
                            }
                            $accountId = ($identity | ConvertFrom-Json).Account
                            $ecrRegistry = "$accountId.dkr.ecr.$env:AWS_DEFAULT_REGION.amazonaws.com"
                            $ecrUri = "$ecrRegistry/$env:ECR_REPOSITORY"
                            Set-Content -Path "ecr-image-uri.txt" -Value $ecrUri -NoNewline

                            $ecrPw = aws ecr get-login-password --region $env:AWS_DEFAULT_REGION
                            if ($LASTEXITCODE -ne 0 -or -not $ecrPw) {
                                throw "Failed to retrieve ECR authorization token."
                            }
                            $authB64 = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes("AWS:$($ecrPw.Trim())"))
                            New-Item -ItemType Directory -Force -Path $env:EPHEMERAL_DOCKER_CFG | Out-Null
                            $cfgJson = @{ auths = @{ $ecrRegistry = @{ auth = $authB64 } } } | ConvertTo-Json -Depth 4
                            Set-Content -Path (Join-Path $env:EPHEMERAL_DOCKER_CFG "config.json") -Value $cfgJson -Encoding Ascii
                            Write-Host "Authenticated ephemeral Docker config for $ecrRegistry"
                        '''
                    }
                    env.ECR_URI = readFile('ecr-image-uri.txt').trim()
                }
            }
        }

        stage('ECR Image Push') {
            when {
                anyOf {
                    branch 'main'
                    expression { return (env.GIT_BRANCH == 'origin/main' || env.GIT_BRANCH == 'main' || !env.GIT_BRANCH) }
                }
            }
            steps {
                script {
                    if (isUnix()) {
                        sh '''#!/usr/bin/env bash
                            set -euo pipefail
                            docker tag "${ECR_REPOSITORY}:${IMAGE_TAG}" "${ECR_URI}:${IMAGE_TAG}"
                            docker push "${ECR_URI}:${IMAGE_TAG}"
                            aws ecr describe-images --region "$AWS_DEFAULT_REGION" \
                              --repository-name "$ECR_REPOSITORY" \
                              --image-ids "imageTag=${IMAGE_TAG}" \
                              --query "imageDetails[0].{Digest:imageDigest,Tags:imageTags,Status:imageStatus}" \
                              --output table
                        '''
                    } else {
                        powershell '''
                            $ErrorActionPreference = 'Stop'
                            $targetRef = "$($env:ECR_URI):$($env:IMAGE_TAG)"
                            docker tag "$($env:ECR_REPOSITORY):$($env:IMAGE_TAG)" $targetRef
                            if ($LASTEXITCODE -ne 0) { throw "docker tag failed" }
                            docker --config $env:EPHEMERAL_DOCKER_CFG push $targetRef
                            if ($LASTEXITCODE -ne 0) { throw "docker push to ECR failed" }
                            aws ecr describe-images --region $env:AWS_DEFAULT_REGION `
                              --repository-name $env:ECR_REPOSITORY `
                              --image-ids "imageTag=$($env:IMAGE_TAG)" `
                              --query "imageDetails[0].{Digest:imageDigest,Tags:imageTags,Status:imageStatus}" `
                              --output table
                            if ($LASTEXITCODE -ne 0) { throw "ECR image verification failed" }
                        '''
                    }
                }
            }
        }

        stage('EKS Deployment using Helm') {
            when {
                anyOf {
                    branch 'main'
                    expression { return (env.GIT_BRANCH == 'origin/main' || env.GIT_BRANCH == 'main' || !env.GIT_BRANCH) }
                }
            }
            steps {
                script {
                    if (isUnix()) {
                        sh '''#!/usr/bin/env bash
                            set -euo pipefail
                            aws eks update-kubeconfig \
                              --region "$AWS_DEFAULT_REGION" \
                              --name "$EKS_CLUSTER_NAME" \
                              --kubeconfig "$EPHEMERAL_KUBECONFIG"

                            helm lint "$HELM_CHART"
                            helm upgrade --install "$HELM_RELEASE" "$HELM_CHART" \
                              --kubeconfig "$EPHEMERAL_KUBECONFIG" \
                              --namespace "$K8S_NAMESPACE" \
                              --create-namespace \
                              --set "image.repository=${ECR_URI}" \
                              --set "image.tag=${IMAGE_TAG}" \
                              --wait --timeout 5m
                        '''
                    } else {
                        powershell '''
                            $ErrorActionPreference = 'Stop'
                            $helmExe = (Get-Command helm -ErrorAction SilentlyContinue).Source
                            if (-not $helmExe -and (Test-Path $env:HELM_WIN_FALLBACK)) {
                                $helmExe = $env:HELM_WIN_FALLBACK
                            }
                            if (-not $helmExe) { throw "helm executable not found on PATH or fallback location." }

                            aws eks update-kubeconfig `
                              --region $env:AWS_DEFAULT_REGION `
                              --name $env:EKS_CLUSTER_NAME `
                              --kubeconfig $env:EPHEMERAL_KUBECONFIG
                            if ($LASTEXITCODE -ne 0) { throw "aws eks update-kubeconfig failed" }

                            & $helmExe lint $env:HELM_CHART
                            if ($LASTEXITCODE -ne 0) { throw "helm lint failed" }

                            & $helmExe upgrade --install $env:HELM_RELEASE $env:HELM_CHART `
                              --kubeconfig $env:EPHEMERAL_KUBECONFIG `
                              --namespace $env:K8S_NAMESPACE `
                              --create-namespace `
                              --set "image.repository=$($env:ECR_URI)" `
                              --set "image.tag=$($env:IMAGE_TAG)" `
                              --wait --timeout 5m
                            if ($LASTEXITCODE -ne 0) { throw "helm upgrade --install failed" }
                        '''
                    }
                }
            }
        }

        stage('Deployment Verification') {
            when {
                anyOf {
                    branch 'main'
                    expression { return (env.GIT_BRANCH == 'origin/main' || env.GIT_BRANCH == 'main' || !env.GIT_BRANCH) }
                }
            }
            steps {
                script {
                    if (isUnix()) {
                        sh '''#!/usr/bin/env bash
                            set -euo pipefail
                            kubectl --kubeconfig "$EPHEMERAL_KUBECONFIG" rollout status "deployment/${HELM_RELEASE}" \
                              -n "$K8S_NAMESPACE" --timeout=300s
                            kubectl --kubeconfig "$EPHEMERAL_KUBECONFIG" get deployment,pods,svc,ingress -n "$K8S_NAMESPACE" -o wide
                            ALB_HOST=$(kubectl --kubeconfig "$EPHEMERAL_KUBECONFIG" get ingress "$HELM_RELEASE" -n "$K8S_NAMESPACE" -o jsonpath='{.status.loadBalancer.ingress[0].hostname}')
                            curl --fail --retry 6 --retry-delay 5 "http://${ALB_HOST}/health"
                            curl --fail --retry 6 --retry-delay 5 "http://${ALB_HOST}/version"
                        '''
                    } else {
                        powershell '''
                            $ErrorActionPreference = 'Stop'
                            kubectl --kubeconfig $env:EPHEMERAL_KUBECONFIG rollout status "deployment/$($env:HELM_RELEASE)" `
                              -n $env:K8S_NAMESPACE --timeout=300s
                            if ($LASTEXITCODE -ne 0) { throw "Kubernetes rollout failed" }

                            kubectl --kubeconfig $env:EPHEMERAL_KUBECONFIG get deployment,pods,svc,ingress -n $env:K8S_NAMESPACE -o wide
                            $albHost = (kubectl --kubeconfig $env:EPHEMERAL_KUBECONFIG get ingress $env:HELM_RELEASE -n $env:K8S_NAMESPACE -o jsonpath='{.status.loadBalancer.ingress[0].hostname}').Trim()
                            if (-not $albHost) { throw "ALB Ingress hostname is empty" }

                            $health = Invoke-RestMethod -Uri "http://$albHost/health" -TimeoutSec 15
                            $ver = Invoke-RestMethod -Uri "http://$albHost/version" -TimeoutSec 15
                            Write-Host "ALB Health: $($health | ConvertTo-Json -Compress)"
                            Write-Host "ALB Version: $($ver | ConvertTo-Json -Compress)"
                            if ($ver.version -ne $env:IMAGE_TAG) {
                                throw "Expected deployed version $($env:IMAGE_TAG), got $($ver.version)"
                            }
                        '''
                    }
                }
            }
        }

        stage('Final Pipeline Status') {
            steps {
                echo "Stage verification complete. Image ${env.ECR_URI ?: env.ECR_REPOSITORY}:${env.IMAGE_TAG} built, verified, and deployed."
            }
        }
    }

    post {
        always {
            script {
                if (!isUnix()) {
                    powershell '''
                        if ($env:EPHEMERAL_DOCKER_CFG -and (Test-Path $env:EPHEMERAL_DOCKER_CFG)) {
                            Remove-Item -Recurse -Force $env:EPHEMERAL_DOCKER_CFG
                        }
                        if ($env:EPHEMERAL_KUBECONFIG -and (Test-Path $env:EPHEMERAL_KUBECONFIG)) {
                            Remove-Item -Force $env:EPHEMERAL_KUBECONFIG
                        }
                    '''
                } else {
                    sh 'rm -rf "$EPHEMERAL_DOCKER_CFG" "$EPHEMERAL_KUBECONFIG" || true'
                }
            }
            archiveArtifacts artifacts: 'ecr-image-uri.txt', allowEmptyArchive: true
            cleanWs()
        }
        success {
            echo 'CI/CD pipeline completed successfully.'
        }
        failure {
            echo 'Pipeline failed. Review the stage logs before retrying.'
        }
    }
}
