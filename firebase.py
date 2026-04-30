import firebase_admin
from firebase_admin import credentials, messaging

cred = credentials.Certificate("chatapp-5bf25-firebase-adminsdk-fbsvc-da0297c376.json")

firebase_admin.initialize_app(cred)