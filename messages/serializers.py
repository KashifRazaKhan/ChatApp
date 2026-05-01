from rest_framework import serializers
from messages.models import Message


class MessageSerializer(serializers.ModelSerializer):
    sender = serializers.StringRelatedField()
    file = serializers.SerializerMethodField()
    is_read = serializers.SerializerMethodField()

    def get_is_read(self, obj):
        request = self.context.get('request')
        if not request:
            return False
        return obj.read_by.filter(user=request.user).exists()

    def get_file(self, obj):
        request = self.context.get('request')
        if obj.file:
            if request:
                return request.build_absolute_uri(obj.file.url)
            return obj.file.url
        return None

    class Meta:
        model = Message
        fields = ['id', 'sender', 'room', 'content', 'message_type',
                  'file', 'is_read', 'created_at']
