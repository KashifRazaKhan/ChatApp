from rest_framework_simplejwt.authentication import JWTAuthentication
from django.utils.timezone import now
from django.contrib.auth import get_user_model

User = get_user_model()

class LastSeenMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response
        self.jwt_authenticator = JWTAuthentication()

    def __call__(self, request):
        user = None
        try:
            auth_result = self.jwt_authenticator.authenticate(request)
            if auth_result is not None:
                user, _ = auth_result
        except Exception:
            pass
        if user and user.is_authenticated:
            User.objects.filter(id=user.id).update(last_seen=now())
        return self.get_response(request)