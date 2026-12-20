import json
from datetime import timedelta

from django.contrib.auth.models import User
from django.test import Client, TestCase
from django.urls import reverse
from django.utils import timezone

from .models import Category, Product, Store, Vendor


class PlatformAuthTests(TestCase):
    def setUp(self):
        self.client = Client()
        self.admin = User.objects.create_user(
            username='admin', password='admin1234', is_staff=True)

    def post(self, url, payload, token=None):
        headers = {}
        if token:
            headers['HTTP_X_AUTH_TOKEN'] = token
        return self.client.post(
            url, data=json.dumps(payload), content_type='application/json', **headers)

    def register(self, username='newvendor'):
        res = self.post(reverse('register'), {
            'username': username,
            'password': 'secret123',
            'email': 'vendor@example.com',
            'ownerName': 'رضا کریمی',
            'phone': '09120000000',
            'storeName': 'فروشگاه نمونه',
            'city': 'تهران',
            'address': 'خیابان نمونه، پلاک ۱',
            'description': 'توضیح کوتاه',
            'deliveryAvailable': True,
            'pickupAvailable': True,
        })
        self.assertEqual(res.status_code, 201, res.content)
        return res.json()['data']

    def test_register_creates_pending_vendor_and_token(self):
        data = self.register()
        self.assertEqual(data['vendor']['status'], Vendor.STATUS_PENDING)
        self.assertTrue(data['token'])
        self.assertEqual(data['vendor']['store']['name'], 'فروشگاه نمونه')

        me = self.client.get(reverse('me'), HTTP_X_AUTH_TOKEN=data['token'])
        self.assertEqual(me.status_code, 200)
        self.assertEqual(me.json()['data']['user']['username'], 'newvendor')

    def test_public_stores_only_shows_approved(self):
        data = self.register()
        stores = self.client.get(reverse('stores')).json()['data']['stores']
        self.assertEqual(stores, [])

        login = self.post(reverse('login'), {
            'username': 'admin', 'password': 'admin1234'})
        admin_token = login.json()['data']['token']
        approve_url = reverse('admin-approve-vendor', args=[data['vendor']['id']])
        res = self.post(approve_url, {}, token=admin_token)
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()['data']['status'], Vendor.STATUS_APPROVED)

        stores = self.client.get(reverse('stores')).json()['data']['stores']
        self.assertEqual(len(stores), 1)
        self.assertEqual(stores[0]['name'], 'فروشگاه نمونه')

    def test_reject_sets_reason_and_profile_edit_resubmits(self):
        data = self.register()
        login = self.post(reverse('login'), {
            'username': 'admin', 'password': 'admin1234'})
        admin_token = login.json()['data']['token']
        reject_url = reverse('admin-reject-vendor', args=[data['vendor']['id']])
        res = self.post(reject_url, {'reason': 'نشانی ناقص است'}, token=admin_token)
        self.assertEqual(res.status_code, 200)
        rejected = res.json()['data']
        self.assertEqual(rejected['status'], Vendor.STATUS_REJECTED)
        self.assertEqual(rejected['rejectionReason'], 'نشانی ناقص است')

        res = self.client.patch(
            reverse('vendor-profile'),
            data=json.dumps({'address': 'نشانی کامل‌شده، پلاک ۱۰'}),
            content_type='application/json',
            HTTP_X_AUTH_TOKEN=data['token'],
        )
        self.assertEqual(res.status_code, 200)
        vendor = res.json()['data']
        self.assertEqual(vendor['status'], Vendor.STATUS_PENDING)
        self.assertEqual(vendor['rejectionReason'], '')
        self.assertEqual(vendor['store']['address'], 'نشانی کامل‌شده، پلاک ۱۰')

    def test_vendor_cannot_access_admin_endpoints(self):
        data = self.register()
        res = self.client.get(reverse('admin-vendors'), HTTP_X_AUTH_TOKEN=data['token'])
        self.assertEqual(res.status_code, 403)

    def test_vendor_catalog_approval_public_visibility_and_archive(self):
        admin_login = self.post(reverse('login'), {
            'username': 'admin', 'password': 'admin1234'})
        admin_token = admin_login.json()['data']['token']

        res = self.post(reverse('admin-categories'), {
            'name': 'لبنیات', 'icon': '🥛', 'sortOrder': 1,
        }, token=admin_token)
        self.assertEqual(res.status_code, 201, res.content)
        category_id = res.json()['data']['id']

        vendor_data = self.register()
        vendor_token = vendor_data['token']

        res = self.post(reverse('vendor-products'), {
            'name': 'شیر کم‌چرب',
            'categoryId': category_id,
            'price': 38000,
            'unit': 'بطری',
            'stock': 12.555,
            'description': 'شیر پاستوریزه',
        }, token=vendor_token)
        self.assertEqual(res.status_code, 201, res.content)
        product = res.json()['data']
        product_id = product['id']
        self.assertEqual(product['stock'], 12.555)
        self.assertTrue(product['active'])

        # فروشگاه هنوز تأیید نشده؛ جزئیات عمومی نباید در دسترس باشد
        res = self.client.get(reverse('store-detail', args=[vendor_data['vendor']['store']['id']]))
        self.assertEqual(res.status_code, 404)

        # تأیید فروشنده و نمایش محصول فعال در صفحه عمومی
        approve_url = reverse('admin-approve-vendor', args=[vendor_data['vendor']['id']])
        self.post(approve_url, {}, token=admin_token)
        store_id = vendor_data['vendor']['store']['id']
        detail = self.client.get(reverse('store-detail', args=[store_id])).json()['data']
        self.assertEqual(detail['productCount'], 1)
        self.assertEqual(detail['products'][0]['name'], 'شیر کم‌چرب')
        self.assertNotIn('stock', detail['products'][0])
        self.assertTrue(detail['products'][0]['inStock'])

        # آرشیو به‌جای حذف فیزیکی
        res = self.client.delete(
            reverse('vendor-product-detail', args=[product_id]), HTTP_X_AUTH_TOKEN=vendor_token)
        self.assertEqual(res.status_code, 200)
        self.assertFalse(res.json()['data']['active'])
        self.assertTrue(Product.objects.filter(id=product_id).exists())

        detail = self.client.get(reverse('store-detail', args=[store_id])).json()['data']
        self.assertEqual(detail['productCount'], 0)

        # بازگردانی از آرشیو
        res = self.client.patch(
            reverse('vendor-product-detail', args=[product_id]),
            data=json.dumps({'active': True}),
            content_type='application/json',
            HTTP_X_AUTH_TOKEN=vendor_token,
        )
        self.assertEqual(res.status_code, 200)
        self.assertTrue(res.json()['data']['active'])
        detail = self.client.get(reverse('store-detail', args=[store_id])).json()['data']
        self.assertEqual(detail['productCount'], 1)

    def test_vendor_cannot_manage_categories_and_invalid_category_rejected(self):
        vendor_data = self.register()
        res = self.post(reverse('admin-categories'), {'name': 'نوشیدنی'}, token=vendor_data['token'])
        self.assertEqual(res.status_code, 403)

        res = self.post(reverse('vendor-products'), {
            'name': 'محصول تست', 'categoryId': 'not-a-category', 'price': 1000,
            'unit': 'عدد', 'stock': 1,
        }, token=vendor_data['token'])
        self.assertEqual(res.status_code, 400)

    def test_category_taxonomy_is_shared_and_products_hidden_when_category_inactive(self):
        admin_login = self.post(reverse('login'), {
            'username': 'admin', 'password': 'admin1234'})
        admin_token = admin_login.json()['data']['token']
        res = self.post(reverse('admin-categories'), {'name': 'نوشیدنی'}, token=admin_token)
        category_id = res.json()['data']['id']

        vendor_data = self.register()
        vendor_token = vendor_data['token']
        res = self.post(reverse('vendor-products'), {
            'name': 'نوشابه', 'categoryId': category_id, 'price': 15000,
            'unit': 'قوطی', 'stock': 5,
        }, token=vendor_token)
        self.assertEqual(res.status_code, 201, res.content)

        self.post(reverse('admin-approve-vendor', args=[vendor_data['vendor']['id']]), {}, token=admin_token)
        store_id = vendor_data['vendor']['store']['id']
        detail = self.client.get(reverse('store-detail', args=[store_id])).json()['data']
        self.assertEqual(detail['productCount'], 1)

        res = self.client.patch(
            reverse('admin-category-detail', args=[category_id]),
            data=json.dumps({'active': False}),
            content_type='application/json',
            HTTP_X_AUTH_TOKEN=admin_token,
        )
        self.assertEqual(res.status_code, 200)
        detail = self.client.get(reverse('store-detail', args=[store_id])).json()['data']
        self.assertEqual(detail['productCount'], 0)

        public_cats = self.client.get(reverse('public-categories')).json()['data']['categories']
        self.assertEqual(public_cats, [])
        self.assertTrue(Category.objects.filter(id=category_id, active=False).exists())
