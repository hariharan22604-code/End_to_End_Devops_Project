variable "aws_region" {
  description = "AWS region for all resources."
  type        = string
  default     = "ap-south-1"
}

variable "project_name" {
  type    = string
  default = "nodejs-eks-cicd"
}

variable "environment" {
  type    = string
  default = "demo"
}

variable "cluster_name" {
  type    = string
  default = "nodejs-demo-eks"
}

variable "kubernetes_version" {
  description = "Set to an EKS Kubernetes version currently supported in the selected region."
  type        = string
}

variable "vpc_cidr" {
  type    = string
  default = "10.20.0.0/16"
}

variable "instance_types" {
  type    = list(string)
  default = ["t3.medium"]
}

variable "desired_size" {
  type    = number
  default = 2
}

variable "min_size" {
  type    = number
  default = 2
}

variable "max_size" {
  type    = number
  default = 3
}

variable "ecr_repository_name" {
  type    = string
  default = "nodejs-demo"
}

variable "cluster_endpoint_public_access_cidrs" {
  description = "Approved public CIDRs allowed to reach the EKS API. Use your IP/32, not 0.0.0.0/0."
  type        = list(string)

  validation {
    condition     = length(var.cluster_endpoint_public_access_cidrs) > 0
    error_message = "Provide at least one approved CIDR for EKS API access."
  }
}

variable "alb_controller_namespace" {
  description = "Kubernetes namespace where the AWS Load Balancer Controller ServiceAccount runs."
  type        = string
  default     = "kube-system"
}

variable "alb_controller_service_account" {
  description = "Kubernetes ServiceAccount name bound to the AWS Load Balancer Controller IAM role via EKS Pod Identity."
  type        = string
  default     = "aws-load-balancer-controller"
}
