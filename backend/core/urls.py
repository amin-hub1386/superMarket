"""مسیرهای API — همه مسیرهای عملیاتی محافظت‌شده (نیاز به توکن ورود)."""
from django.urls import path
from . import views
from . import views_accounting
from . import views_purchases
from . import views_hr
from . import views_reports
from . import views_system
from . import security
from . import integrity
from . import command
from .security import protected

urlpatterns = [
    # ---------- احراز هویت (بدون توکن) ----------
    path('auth/login/', security.login),
    path('auth/logout/', security.logout),
    path('auth/change-password/', security.change_password),
    path('auth/me/', security.me),
    path('auth/sessions/', security.sessions),

    # ---------- محافظت‌شده: پایه ----------
    path('products/', protected(views.products)),
    path('products/<str:pid>/', protected(views.product_detail)),
    path('transactions/', protected(views.transactions)),
    path('transactions/clear/', protected(views.transactions_clear)),
    path('transactions/<str:tid>/', protected(views.transaction_detail)),
    path('stats/', protected(views.stats)),

    # ---------- مرحله ۱ — حسابداری ----------
    path('accounts/', protected(views_accounting.accounts)),
    path('accounts/<str:aid>/', protected(views_accounting.account_detail)),
    path('parties/', protected(views_accounting.parties)),
    path('parties/<str:pid>/', protected(views_accounting.party_detail)),
    path('reports/pl/', protected(views_accounting.report_pl)),
    path('reports/monthly/', protected(views_accounting.report_monthly)),

    # ---------- مرحله ۲ — خرید و تأمین ----------
    path('suppliers/', protected(views_purchases.suppliers)),
    path('suppliers/<str:sid>/', protected(views_purchases.supplier_detail)),
    path('purchases/', protected(views_purchases.purchases)),
    path('purchases/<str:iid>/', protected(views_purchases.purchase_detail)),
    path('wastes/', protected(views_purchases.wastes)),
    path('stockcounts/', protected(views_purchases.stockcounts)),

    # ---------- مرحله ۳ — کارکنان و داشبورد ----------
    path('employees/', protected(views_hr.employees)),
    path('employees/<str:eid>/', protected(views_hr.employee_detail)),
    path('salaries/', protected(views_hr.salaries)),
    path('dashboard/', protected(views_reports.dashboard)),

    # ---------- فاز حفاظت — سیستم ----------
    path('backups/', protected(views_system.backups)),
    path('backups/auto/', protected(views_system.backup_auto)),
    path('backups/status/', protected(views_system.backups_status)),
    path('backups/<str:name>/download/', protected(views_system.backup_download)),
    path('backup/export/', protected(views_system.backup_export)),
    path('backup/import/', protected(views_system.backup_import)),
    path('export/excel/', protected(views_system.export_excel)),
    path('audit/', protected(views_system.audit_log)),
    path('integrity/check/', protected(integrity.integrity_check)),

    # ---------- داشبورد مدیریتی (مأموریت ۲) ----------
    path('command/', protected(command.command)),
    path('command/alerts/check/', protected(command.alerts_check)),
    path('goal/', protected(command.goal)),
    path('transfers/', protected(command.transfers)),
]