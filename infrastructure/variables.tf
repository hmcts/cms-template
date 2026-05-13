variable "product" {}
variable "component" {}

variable "location" {
  default = "UK South"
}

variable "env" {}

variable "subscription" {}

variable "jenkins_AAD_objectId" {
  description = "Azure AD object ID of the Jenkins identity needing access to the vault."
}

variable "common_tags" {
  type = map(string)
}

variable "family" {
  default     = "C"
  description = "SKU family/pricing group (C for Basic/Standard, P for Premium)."
}

variable "sku_name" {
  default     = "Basic"
  description = "SKU of Redis to use. Possible values: Basic, Standard, Premium."
}

variable "capacity" {
  default     = "1"
  description = "Size of the Redis cache. Valid values: 1, 2, 3, 4, 5."
}
