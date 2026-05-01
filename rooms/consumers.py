import json
from asgiref.sync import sync_to_async
from channels.generic.websocket import AsyncWebsocketConsumer
from django.contrib.auth import get_user_model
from .models import ChatRoom
from messages.models import Message, MessageRead
from accounts.utils import user_exists_in_room, set_user_in_room, remove_user_from_room
from firebase_admin import messaging
import firebase

User = get_user_model()

class ChatConsumer(AsyncWebsocketConsumer):
    async def connect(self):
        self.room_id = self.scope['url_route']['kwargs']['room_id']
        self.room_group_name = f'chat_{self.room_id}'
        self.user = self.scope["user"]

        if not self.user.is_authenticated:
            await self.close()
            return

        is_member = await self.is_user_in_room()
        if not is_member:
            await self.close()
            return

        await self.channel_layer.group_add(
            self.room_group_name,
            self.channel_name
        )
        await self.accept()
        set_user_in_room(self.user.id, self.room_id)

        read_message_ids = await self.mark_unread_messages_as_read()

        if read_message_ids:
            await self.channel_layer.group_send(
                self.room_group_name,
                {
                    'type': 'messages_read',
                    'user': str(self.user),
                    'message_ids': read_message_ids,
                }
            )

    async def disconnect(self, close_code):
        remove_user_from_room(self.user.id, self.room_id)
        await self.channel_layer.group_discard(
            self.room_group_name,
            self.channel_name
        )

    async def receive(self, text_data):
        data = json.loads(text_data)

        content = data.get('message')
        message_type = data.get('message_type', 'text')

        message_obj = await self.save_message(content, message_type)

        await self.mark_message_as_read(message_obj.id)

        await self.channel_layer.group_send(
            self.room_group_name,
            {
                'type': 'chat_message',
                'room_id': self.room_id,
                'id': message_obj.id,
                'message': message_obj.content,
                'message_type': message_obj.message_type,
                'file': message_obj.file.url if message_obj.file else None,
                'user': str(self.user),
                'created_at': str(message_obj.created_at),
            }
        )

        await self.send_push_to_offline_members(content)

    async def chat_message(self, event):
        if event['user'] != str(self.user):
            await self.mark_message_as_read(event['id'])
            await self.channel_layer.group_send(
                self.room_group_name,
                {
                    'type': 'messages_read',
                    'user': str(self.user),
                    'message_ids': [event['id']],
                }
            )

        await self.send(text_data=json.dumps(event))

    async def messages_read(self, event):
        await self.send(text_data=json.dumps(event))

    @sync_to_async
    def mark_unread_messages_as_read(self):

        already_read_ids = MessageRead.objects.filter(
            message__room_id=self.room_id,
            user=self.user,
        ).values_list('message_id', flat=True)

        unread_messages = Message.objects.filter(
            room_id=self.room_id,
            is_deleted=False,
        ).exclude(id__in=already_read_ids)

        reads = [MessageRead(message=msg, user=self.user)
            for msg in unread_messages]
        MessageRead.objects.bulk_create(reads, ignore_conflicts=True)

        return [msg.id for msg in unread_messages]

    @sync_to_async
    def mark_message_as_read(self, message_id):
        MessageRead.objects.get_or_create(
            message_id=message_id,
            user=self.user,
        )

    @sync_to_async
    def save_message(self, content, message_type):
        return Message.objects.create(
            sender=self.user,
            room_id=self.room_id,
            content=content,
            message_type=message_type,
        )

    @sync_to_async
    def is_user_in_room(self):
        return ChatRoom.objects.filter(
            id=self.room_id,
            members=self.user
        ).exists()

    @sync_to_async
    def send_push_to_offline_members(self, content):
        members = ChatRoom.objects.get(id=self.room_id).members.exclude(id=self.user.id)

        for member in members:
            if user_exists_in_room(member.id, self.room_id):
                continue

            tokens = list(member.fcm_tokens.values_list('token', flat=True))
            if not tokens:
                continue

            body = content if len(content) <= 100 else content[:97] + '...'

            message = messaging.MulticastMessage(
                notification=messaging.Notification(
                    title=str(self.user),
                    body=body,
                ),
                data={'room_id': str(self.room_id)},
                tokens=tokens,
            )
            messaging.send_each_for_multicast(message)