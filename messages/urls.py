from django.urls import path, include
from rest_framework.routers import DefaultRouter
from . import views

router = DefaultRouter()
router.register('', views.MessageViewSet)

urlpatterns = [
    path('send-file/', views.SendFileView.as_view()),
    path('', include(router.urls)),
]