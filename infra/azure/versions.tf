# Azure 側のリソース(OpenTofu)。
# 仕様: docs/01-architecture/README.md「Azure の構成」
#
# 手元の設定は infra/local.json から読む(コミットしない)。
# backend と encryption で locals を使うのは OpenTofu の機能(Terraform では動かない)。

locals {
  local_json = jsondecode(file("${path.module}/../local.json"))
}

terraform {
  required_version = ">= 1.8"

  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = "~> 4.0"
    }
  }

  # 状態のファイルは Azure のストレージに置き、az login のアカウントで読み書きする
  backend "azurerm" {
    resource_group_name  = "agorawl-tfstate"
    storage_account_name = local.local_json.azureStateStorage
    container_name       = "tfstate"
    key                  = "agorawl.tfstate"
    use_azuread_auth     = true
  }

  # 状態のファイルには接続のキーが入るため、合言葉で暗号化する
  encryption {
    key_provider "pbkdf2" "passphrase" {
      passphrase = local.local_json.azureStatePassphrase
    }
    method "aes_gcm" "main" {
      keys = key_provider.pbkdf2.passphrase
    }
    state {
      method   = method.aes_gcm.main
      enforced = true
    }
    plan {
      method   = method.aes_gcm.main
      enforced = true
    }
  }
}

provider "azurerm" {
  features {}
  subscription_id = local.local_json.azureSubscriptionId
}
