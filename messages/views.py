from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.pagination import PageNumberPagination

from rooms.models import ChatRoom
from messages.models import Message
from messages.serializers import MessageSerializer


class MessageViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = MessageSerializer
    queryset = Message.objects.filter(is_deleted=False)
    pagination_class = PageNumberPagination
    page_size = 20

    def get_queryset(self):
        user = self.request.user
        qs = super().get_queryset()
        room_id = self.request.query_params.get('room')
        if room_id:
            qs = qs.filter(room_id=room_id, room__members=user)

        return qs.order_by('created_at')

    @action(detail=True, methods=['delete'])
    def soft_delete(self, request, pk=None):
        try:
            message = Message.objects.get(pk=pk, is_deleted=False)
        except Message.DoesNotExist:
            raise NotFound("Message not found.")

        if message.sender != request.user:
            raise PermissionDenied("You can only delete your own messages.")

        message.is_deleted = True
        message.save(update_fields=['is_deleted'])
        return Response(status=status.HTTP_204_NO_CONTENT)


class SendFileView(APIView):
    def post(self, request):
        user = request.user
        file = request.FILES['file']
        room_id = request.data['room_id']

        is_member = ChatRoom.objects.filter(id=room_id, members=user).exists()
        if not is_member:
            raise PermissionDenied("You are not a member of this room.")

        message = Message.objects.create(sender=request.user, room_id=room_id,file=file,message_type='file')

        channel_layer = get_channel_layer()
        async_to_sync(channel_layer.group_send)(
            f'chat_{room_id}',
            {
                'type': 'chat_message',
                'id': message.id,
                'message': None,
                'message_type': 'file',
                'file': message.file.url,
                'user': request.user.username,
                'created_at': str(message.created_at)
            }
        )

        return Response({
            "message_id": message.id,
            "room_id": room_id,
            "file_url": message.file.url,
            "message_type": "file"
        })