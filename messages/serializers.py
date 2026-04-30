from rest_framework import serializers
from messages.models import Message


class MessageSerializer(serializers.ModelSerializer):
    sender = serializers.StringRelatedField()
    file = serializers.SerializerMethodField()

    class Meta:
        model = Message
        fields = ['id','sender', 'room', 'content', 'message_type',
                  'file', 'created_at',]

    def get_file(self, obj):
        request = self.context.get('request')
        if obj.file:
            if request:
                return request.build_absolute_uri(obj.file.url)
            return obj.file.url
        return None