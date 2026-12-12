locals {
  location = "japaneast"
  # 予算(請求の通貨。日本で登録したサブスクリプションは円)。AWS 側の月250ドルの半分の125ドル分
  budget_amount = 19000
  # 予算に対する割合で知らせる(1つの予算に付けられる通知は5つまで)
  budget_thresholds = [20, 40, 60, 80, 100]
  # モデルのデプロイ。capacity は、1分あたりに使える量(単位と割り当ての上限はモデルごとに違う)
  models = {
    "Kimi-K3.1-Pro"   = { format = "MoonshotAI", version = "2026-11-04", capacity = 50 }
    "DeepSeek-V4-Pro" = { format = "DeepSeek", version = "2026-04-23", capacity = 20 }
  }
}

resource "azurerm_resource_group" "main" {
  name     = "agorawl"
  location = local.location
}

# モデルを呼ぶための Foundry のリソース
resource "azurerm_cognitive_account" "foundry" {
  name                  = "agorawl-foundry"
  location              = azurerm_resource_group.main.location
  resource_group_name   = azurerm_resource_group.main.name
  kind                  = "AIServices"
  sku_name              = "S0"
  custom_subdomain_name = "agorawl-foundry"

  # Foundry のポータルでリソースを開くと、プロジェクトが作られ、この2つが有効になる。
  # 無効のまま書くと、リソースの作り直しになる
  project_management_enabled = true
  identity {
    type = "SystemAssigned"
  }

  lifecycle {
    # 作り直すとキーが変わり、AWS から呼べなくなる
    prevent_destroy = true
  }
}

# 選べるモデル(docs/04-app/README.md「選べるモデル」)のデプロイ。名前が、モデル ID の azure/ の後ろになる
resource "azurerm_cognitive_deployment" "model" {
  for_each             = local.models
  name                 = each.key
  cognitive_account_id = azurerm_cognitive_account.foundry.id

  model {
    format  = each.value.format
    name    = each.key
    version = each.value.version
  }

  sku {
    name     = "GlobalStandard"
    capacity = each.value.capacity
  }

  lifecycle {
    # 新しい既定の版が出ると Azure が自動で上げるため、版の違いは戻さない
    ignore_changes = [model[0].version]
  }
}

data "azurerm_subscription" "current" {}

# 費用の通知。知らせるだけで、止めない
resource "azurerm_consumption_budget_subscription" "monthly" {
  name            = "agorawl-monthly"
  subscription_id = data.azurerm_subscription.current.id
  amount          = local.budget_amount
  time_grain      = "Monthly"

  time_period {
    # 月の初め。過去の日付は付けられないため、作った月の1日にする
    start_date = "2026-12-01T00:00:00Z"
  }

  dynamic "notification" {
    for_each = local.budget_thresholds
    content {
      enabled        = true
      threshold      = notification.value
      operator       = "GreaterThanOrEqualTo"
      threshold_type = "Actual"
      contact_emails = [local.local_json.adminEmail]
    }
  }
}

output "foundry_endpoint" {
  value = azurerm_cognitive_account.foundry.endpoint
}
