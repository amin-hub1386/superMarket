from django.urls import path

from . import views

urlpatterns = [
    path('auth/register/customer/', views.register_customer, name='register-customer'),
    path('auth/register/', views.register, name='register'),
    path('auth/login/', views.login, name='login'),
    path('auth/logout/', views.logout, name='logout'),
    path('auth/me/', views.me, name='me'),

    path('vendor/profile/', views.vendor_profile, name='vendor-profile'),

    path('admin/vendors/', views.admin_vendors, name='admin-vendors'),
    path('admin/vendors/<uuid:vid>/approve/', views.admin_approve_vendor, name='admin-approve-vendor'),
    path('admin/vendors/<uuid:vid>/reject/', views.admin_reject_vendor, name='admin-reject-vendor'),

    path('admin/categories/', views.admin_categories, name='admin-categories'),
    path('admin/categories/<uuid:cid>/', views.admin_category_detail, name='admin-category-detail'),

    path('vendor/products/', views.vendor_products, name='vendor-products'),
    path('vendor/products/<uuid:pid>/', views.vendor_product_detail, name='vendor-product-detail'),

    path('catalog/categories/', views.public_categories, name='public-categories'),
    path('stores/', views.public_stores, name='stores'),
    path('stores/<uuid:sid>/', views.public_store_detail, name='store-detail'),

    path('orders/', views.orders, name='orders'),
    path('orders/<str:code>/', views.order_detail, name='order-detail'),
    path('orders/<str:code>/pay/', views.pay_order, name='pay-order'),

    path('vendor/suborders/', views.vendor_suborders, name='vendor-suborders'),
    path('vendor/suborders/<uuid:sid>/action/', views.vendor_suborder_action, name='vendor-suborder-action'),
]
