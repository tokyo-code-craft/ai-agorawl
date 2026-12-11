locals {
  location = "japaneast"
  # 予算(請求の通貨。日本で登録したサブスクリプションは円)。AWS 側の月250ドルの半分の125ドル分
  budget_amount = 19000
  # 予算に対する割合で知らせる(1つの予算に付けられる通知は5つまで)
  budget_thresholds = [20, 40, 60, 80, 100]
}

resource "azurerm_resource_group" "main" {
  name     = "agorawl"
  location = local.location
}

# モデルを呼ぶための Foundry のリソース。モデルのデプロイは、呼んで確かめてから足す(Issue #117)
resource "azurerm_cognitive_account" "foundry" {
  name                  = "agorawl-foundry"
  location              = azurerm_resource_group.main.location
  resource_group_name   = azurerm_resource_group.main.name
  kind                  = "AIServices"
  sku_name              = "S0"
  custom_subdomain_name = "agorawl-foundry"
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
