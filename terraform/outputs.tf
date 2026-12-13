output "cluster_name" {
  value = module.eks.cluster_name
}

output "cluster_endpoint" {
  value = module.eks.cluster_endpoint
}

output "vpc_id" {
  value = module.vpc.vpc_id
}

output "ecr_repository_url" {
  value = aws_ecr_repository.app.repository_url
}

output "region" {
  value = var.aws_region
}

output "eks_pod_identity_agent_addon_arn" {
  description = "ARN of the EKS Pod Identity Agent add-on."
  value       = try(module.eks.cluster_addons["eks-pod-identity-agent"].arn, null)
}

output "aws_load_balancer_controller_role_arn" {
  description = "IAM role ARN assumed by the AWS Load Balancer Controller via EKS Pod Identity."
  value       = aws_iam_role.aws_load_balancer_controller.arn
}

output "aws_load_balancer_controller_pod_identity_association_id" {
  description = "EKS Pod Identity association ID for the AWS Load Balancer Controller ServiceAccount."
  value       = aws_eks_pod_identity_association.aws_load_balancer_controller.association_id
}
