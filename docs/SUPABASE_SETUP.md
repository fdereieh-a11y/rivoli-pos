# إعداد Supabase (خطوة بخطوة — من iPhone أو iPad)

> **قاعدة ثابتة:** لا تُرسل أي كلمة مرور أو مفتاح في المحادثة، ولا تضعه في أي ملف بالمشروع.
> المفتاح الوحيد الذي يدخل GitHub هو **المفتاح العام (anon / publishable)**.
> المفتاح السري (**service_role / secret**) لا يُنسخ إلى أي مكان أبداً.

## 1) إنشاء المشروع
1. افتح Safari وادخل إلى `supabase.com` وسجّل دخولك (يمكن عبر GitHub).
2. اضغط **New project**.
3. الاسم: `rivoli-pos`. المنطقة: الأقرب (مثل Frankfurt).
4. **Database Password:** اضغط Generate واحفظها في «كلمات السر» على iPhone. لا ترسلها لأحد.
5. انتظر حتى يجهز المشروع (دقيقتان تقريباً).

## 2) تشغيل ملف قاعدة البيانات
1. من القائمة الجانبية: **SQL Editor** ← **New query**.
2. افتح الملف `supabase/migrations/0001_stores_profiles_roles.sql` من GitHub
   (اضغط زر **Raw** ثم انسخ النص كاملاً).
3. الصقه في المحرر واضغط **Run**. يجب أن تظهر **Success**.
4. للتأكد: **Table Editor** ← يجب أن ترى `stores` (فيه صف واحد: rivoli) و`profiles` (فارغ).

## 3) إعدادات تسجيل الدخول
1. **Authentication** ← **Sign In / Providers** ← **Email**:
   - أوقف **Allow new users to sign up** (لا أحد يسجّل نفسه؛ الحسابات تنشأ منك فقط).
   - أوقف **Confirm email** (الحسابات داخلية).

## 4) نسخ القيم العامة إلى GitHub
1. في Supabase: https://supabase.com/dashboard/project/_/settings/api-keys
2. انسخ **Project URL** (من صفحة Data API أو زر Connect).
3. انسخ **publishable** أو **anon public** key. ⚠️ ليس `service_role` وليس `secret`.
4. في GitHub: https://github.com/fdereieh-a11y/rivoli-pos/settings/variables/actions
   ← **New repository variable**:
   - `VITE_SUPABASE_URL` = الـ Project URL
   - `VITE_SUPABASE_ANON_KEY` = المفتاح العام
5. إذا وضعت المفتاح السري بالخطأ: التطبيق سيرفضه والنشر سيتوقف. احذفه فوراً، ثم من Supabase
   اعمل **Roll / Regenerate** للمفتاح السري.

## 4ب) إنشاء حسابي المالك والموظف
1. شغّل الملفين `supabase/migrations/0002_setup_user.sql` ثم `0003_setup_user_email.sql` في SQL Editor (مرة واحدة).
2. افتح **Authentication > Users** ← **Add user** ← **Create new user**:
   - Email: بريدك العادي (يسمح باسترجاع كلمة المرور)، أو اسم مستخدم + `@rivoli-pos.internal`
   - Password: تختارها أنت (8 أحرف على الأقل)
   - فعّل **Auto Confirm User**
3. كرر للموظف، مثلاً `rivoli1@rivoli-pos.internal`.
4. في SQL Editor:
   ```sql
   select public.setup_user('your.email@gmail.com', 'فتحي', 'owner');
   select public.setup_user('rivoli1', 'اسم الموظف', 'employee');
   ```
5. تغيير كلمة مرور لاحقاً: Authentication > Users ← المستخدم ← **Reset / Update password**.
6. تعطيل الموظف: من التطبيق (المالك ← المستخدمون ← تعطيل).

## 4ج) المرحلة الثانية — المنتجات والمخزون
شغّل الملف `supabase/migrations/0004_products_inventory.sql` في SQL Editor مرة واحدة.

## 4د) المرحلة الثالثة — المبيعات
شغّل الملف `supabase/migrations/0005_sales.sql` في SQL Editor مرة واحدة (بعد 0004)،
ثم `supabase/migrations/0006_sale_price_override.sql`.
إعادة تشغيله آمنة ولا تحذف بيانات.

## 5) النسخ الاحتياطي (قبل أي بيانات حقيقية)
- الخطة المجانية في Supabase **لا تضمن** نسخاً احتياطية قابلة للاستعادة الذاتية. قبل الاستخدام الفعلي
  نحتاج قراراً: خطة Pro (نسخ يومي) أو نسخ يدوي دوري عبر GitHub Actions إلى مكان آمن.
  سيتم توثيق واختبار الاستعادة في المرحلة السادسة.

