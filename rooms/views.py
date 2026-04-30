from rest_framework import viewsets, generics

from .models import ChatRoom
from .serializers import ChatRoomSerializer


class ChatRoomViewSet(viewsets.ModelViewSet):
    queryset = ChatRoom.objects.all().order_by('-created_at')
    serializer_class = ChatRoomSerializer

    def get_queryset(self):
        user = self.request.user
        return ChatRoom.objects.filter(members=user)

    def perform_create(self, serializer):
        room = serializer.save()
        room.members.add(self.request.user)
