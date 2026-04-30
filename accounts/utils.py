from django.core.cache import cache


def set_user_in_room(user_id, room_id):
    cache.set(f"user:{user_id}:room:{room_id}", True)

def remove_user_from_room(user_id, room_id):
    cache.delete(f"user:{user_id}:room:{room_id}")

def user_exists_in_room(user_id, room_id):
    return cache.get(f"user:{user_id}:room:{room_id}") is not None