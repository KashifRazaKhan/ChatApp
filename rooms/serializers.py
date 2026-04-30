from rest_framework import serializers
from .models import ChatRoom
from accounts.models import User


class ChatRoomSerializer(serializers.ModelSerializer):
    members = serializers.PrimaryKeyRelatedField(queryset=User.objects.all(), many=True)
    display_name = serializers.SerializerMethodField()

    class Meta:
        model = ChatRoom
        fields = ['id', 'name', 'room_type', 'members', 'created_at', 'display_name']
        read_only_fields = ['id', 'created_at']

    def get_display_name(self, obj):
        user = self.context['request'].user

        if obj.room_type == 'private':
            other_user = obj.members.exclude(id=user.id).first()
            return other_user.get_full_name() if other_user else "Unknown"

    def create(self, validated_data):
        members = validated_data.pop('members', [])
        chat_room = ChatRoom.objects.create(**validated_data)
        chat_room.members.set(members)
        return chat_room

    def update(self, instance, validated_data):
        new_members = validated_data.pop('members', None)

        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()
        if new_members is not None:
            instance.members.add(*new_members)
        return instance
