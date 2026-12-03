from django.contrib import admin
from django.urls import path, include

urlpatterns = [
    path('admin/', admin.site.urls),
    # Auth (token, refresh, sign-up, password reset) and /users/ live in the users app
    path('api/v1/', include('apps.users.urls')),
    path('api/v1/', include('apps.projects.urls')),
    path('api/v1/', include('apps.curriculums.urls')),
]
