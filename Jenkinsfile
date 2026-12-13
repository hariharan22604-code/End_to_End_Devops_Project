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
        string(
            name: 'AWS_PROFILE',
            defaultValue: 'devops-project',
            description: 'AWS CLI profile name (leave blank on EC2 instance-profile runners).'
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
    }

    stages {
        stage('Checkout') {
            steps {
                checkout scm
                script {
                    def shortSha = ''
                    if (isUnix()) {
                        shortSha = sh(script: 'git rev-parse --short=12 HEAD', returnStdout: true).trim()
                        env.EPHEMERAL_DOCKER_CFG = "${env.WORKSPACE}/.tmp-docker-cfg-${env.BUILD_NUMBER}"
                        env.EPHEMERAL_KUBECONFIG = "${env.WORKSPACE}/.tmp-kubeconfig-${env.BUILD_NUMBER}"
                    } else {
                        def winToolDirs = [
                            'C:\\Program Files\\nodejs',
                            'C:\\Program Files\\Docker\\Docker\\resources\\bin',
                            'C:\\Program Files\\Amazon\\AWSCLIV2',
                            'C:\\Program Files\\Git\\cmd',
                            'C:\\Windows\\System32\\WindowsPowerShell\\v1.0',
                            'C:\\Users\\Hariharan R\\AppData\\Local\\Microsoft\\WinGet\\Packages\\Helm.Helm_Microsoft.Winget.Source_8wekyb3d8bbwe\\windows-amd64'
                        ].findAll { dir -> fileExists(dir) }
                        if (!winToolDirs.isEmpty()) {
                            env.PATH = "${winToolDirs.join(';')};${env.PATH}"
                        }
                        shortSha = bat(script: '@git rev-parse --short=12 HEAD', returnStdout: true).trim()
                        env.EPHEMERAL_DOCKER_CFG = "${env.WORKSPACE}\\.tmp-docker-cfg-${env.BUILD_NUMBER}"
                        env.EPHEMERAL_KUBECONFIG = "${env.WORKSPACE}\\.tmp-kubeconfig-${env.BUILD_NUMBER}"
                    }
                    env.GIT_SHORT_SHA = shortSha
                    env.IMAGE_TAG = "1.0.0-${shortSha}-b${env.BUILD_NUMBER}"
                    def selectedProfile = params.containsKey('AWS_PROFILE') ? (params.AWS_PROFILE ?: '').trim() : 'devops-project'
                    if (selectedProfile) {
                        env.AWS_PROFILE = selectedProfile
                    }
                    echo "Checked out commit ${env.GIT_SHORT_SHA}; immutable image tag = ${env.IMAGE_TAG}; AWS profile = ${env.AWS_PROFILE ?: 'instance-profile/default'}"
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
                            test -s coverage/lcov.info
                        '''
                    } else {
                        bat '''
                            @echo off
                            call npm test || exit /b 1
                            if not exist "coverage\\lcov.info" (
                              echo ERROR: coverage\\lcov.info was not generated.
                              exit /b 1
                            )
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
                            bat '''
                                @echo off
                                docker run --rm --network sonarqube_sonar-network ^
                                  -e SONAR_HOST_URL=http://sonarqube:9000 ^
                                  -e SONAR_TOKEN=%SONAR_TOKEN% ^
                                  -v "%WORKSPACE%:/usr/src" -w /usr/src ^
                                  sonarsource/sonar-scanner-cli:latest ^
                                  -Dsonar.qualitygate.wait=true || exit /b 1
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
                        bat '''
                            @echo off
                            set "ACCOUNT_ID="
                            for /f "usebackq delims=" %%i in (`aws sts get-caller-identity --query Account --output text 2^>nul`) do set "ACCOUNT_ID=%%i"
                            if "%ACCOUNT_ID%"=="" (
                              echo ERROR: AWS authentication failed or SSO session expired. Provide short-lived AWS credentials or refresh SSO.
                              exit /b 1
                            )
                            set "ECR_REGISTRY=%ACCOUNT_ID%.dkr.ecr.%AWS_DEFAULT_REGION%.amazonaws.com"
                            echo %ECR_REGISTRY%/%ECR_REPOSITORY%> ecr-image-uri.txt
                            aws ecr get-login-password --region %AWS_DEFAULT_REGION% | node -e "const fs=require('fs'),p=require('path');let pw='';process.stdin.on('data',d=>pw+=d);process.stdin.on('end',()=>{pw=pw.trim();if(!pw)process.exit(1);const dir=process.env.EPHEMERAL_DOCKER_CFG;fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(p.join(dir,'config.json'),JSON.stringify({auths:{[process.env.ECR_REGISTRY]:{auth:Buffer.from('AWS:'+pw).toString('base64')}}}));});" || exit /b 1
                            echo Authenticated ephemeral Docker config for %ECR_REGISTRY%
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
                        bat '''
                            @echo off
                            docker tag "%ECR_REPOSITORY%:%IMAGE_TAG%" "%ECR_URI%:%IMAGE_TAG%" || exit /b 1
                            docker --config "%EPHEMERAL_DOCKER_CFG%" push "%ECR_URI%:%IMAGE_TAG%" || exit /b 1
                            aws ecr describe-images --region %AWS_DEFAULT_REGION% ^
                              --repository-name %ECR_REPOSITORY% ^
                              --image-ids "imageTag=%IMAGE_TAG%" ^
                              --query "imageDetails[0].{Digest:imageDigest,Tags:imageTags,Status:imageStatus}" ^
                              --output table || exit /b 1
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
                        bat '''
                            @echo off
                            aws eks update-kubeconfig ^
                              --region %AWS_DEFAULT_REGION% ^
                              --name %EKS_CLUSTER_NAME% ^
                              --kubeconfig "%EPHEMERAL_KUBECONFIG%" || exit /b 1

                            helm lint "%HELM_CHART%" || exit /b 1
                            helm upgrade --install "%HELM_RELEASE%" "%HELM_CHART%" ^
                              --kubeconfig "%EPHEMERAL_KUBECONFIG%" ^
                              --namespace "%K8S_NAMESPACE%" ^
                              --create-namespace ^
                              --set "image.repository=%ECR_URI%" ^
                              --set "image.tag=%IMAGE_TAG%" ^
                              --wait --timeout 5m || exit /b 1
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
                        bat '''
                            @echo off
                            kubectl --kubeconfig "%EPHEMERAL_KUBECONFIG%" rollout status "deployment/%HELM_RELEASE%" ^
                              -n "%K8S_NAMESPACE%" --timeout=300s || exit /b 1
                            kubectl --kubeconfig "%EPHEMERAL_KUBECONFIG%" get deployment,pods,svc,ingress -n "%K8S_NAMESPACE%" -o wide || exit /b 1

                            set "ALB_HOST="
                            for /f "usebackq delims=" %%i in (`kubectl --kubeconfig "%EPHEMERAL_KUBECONFIG%" get ingress "%HELM_RELEASE%" -n "%K8S_NAMESPACE%" "-o=jsonpath={.status.loadBalancer.ingress[0].hostname}"`) do set "ALB_HOST=%%i"
                            if "%ALB_HOST%"=="" (
                              echo ERROR: ALB Ingress hostname is empty
                              exit /b 1
                            )

                            node -e "async function main(){const h=process.env.ALB_HOST,t=process.env.IMAGE_TAG;for(const ep of ['/health','/version']){const r=await fetch('http://'+h+ep);if(!r.ok)throw new Error(ep+' HTTP '+r.status);const b=await r.json();console.log(ep,JSON.stringify(b));if(ep==='/version'&&b.version!==t)throw new Error('Expected '+t+', got '+b.version);}}main().catch(e=>{console.error(e);process.exit(1);});" || exit /b 1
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
                if (isUnix()) {
                    sh 'rm -rf "$EPHEMERAL_DOCKER_CFG" "$EPHEMERAL_KUBECONFIG" || true'
                } else {
                    bat '''
                        @echo off
                        if defined EPHEMERAL_DOCKER_CFG if exist "%EPHEMERAL_DOCKER_CFG%" rmdir /s /q "%EPHEMERAL_DOCKER_CFG%"
                        if defined EPHEMERAL_KUBECONFIG if exist "%EPHEMERAL_KUBECONFIG%" del /f /q "%EPHEMERAL_KUBECONFIG%"
                    '''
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
