package br.com.radio80hits.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

public class RadioForegroundService extends Service {
    public static final String CHANNEL_ID = "radio_80_hits_playback";
    public static final int NOTIFICATION_ID = 8081;
    public static final String ACTION_START = "br.com.radio80hits.app.ACTION_START";
    public static final String ACTION_STOP = "br.com.radio80hits.app.ACTION_STOP";
    public static final String BROADCAST_STOP_RADIO = "br.com.radio80hits.app.STOP_RADIO";
    public static final String EXTRA_STATION_NAME = "station_name";

    private PowerManager.WakeLock wakeLock;

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : ACTION_START;

        if (ACTION_STOP.equals(action)) {
            Intent broadcast = new Intent(BROADCAST_STOP_RADIO);
            broadcast.setPackage(getPackageName());
            sendBroadcast(broadcast);
            releaseWakeLock();
            stopForeground(STOP_FOREGROUND_REMOVE);
            stopSelf();
            return START_NOT_STICKY;
        }

        String stationName = intent != null ? intent.getStringExtra(EXTRA_STATION_NAME) : null;
        if (stationName == null || stationName.trim().isEmpty()) {
            stationName = getString(R.string.app_name);
        }

        Notification notification = buildNotification(stationName);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(
                    NOTIFICATION_ID,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
                );
            } else {
                startForeground(NOTIFICATION_ID, notification);
            }
            acquireWakeLock();
        } catch (Exception ignored) {
            stopSelf();
        }

        return START_NOT_STICKY;
    }

    private Notification buildNotification(String stationName) {
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent openPending = PendingIntent.getActivity(
            this,
            0,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent stopIntent = new Intent(this, RadioForegroundService.class);
        stopIntent.setAction(ACTION_STOP);
        PendingIntent stopPending = PendingIntent.getService(
            this,
            1,
            stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Notification.Action stopAction = new Notification.Action.Builder(
            android.R.drawable.ic_media_pause,
            "Parar rádio",
            stopPending
        ).build();

        return new Notification.Builder(this, CHANNEL_ID)
            .setContentTitle(stationName + " • Ao vivo")
            .setContentText("Tocando programação ao vivo 24h")
            .setSmallIcon(R.drawable.ic_stat_radio)
            .setContentIntent(openPending)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .addAction(stopAction)
            .build();
    }

    private void createNotificationChannel() {
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager == null) return;
        NotificationChannel channel = new NotificationChannel(
            CHANNEL_ID,
            "Reprodução da Rádio",
            NotificationManager.IMPORTANCE_LOW
        );
        channel.setDescription("Mantém a rádio tocando em segundo plano");
        channel.setShowBadge(false);
        manager.createNotificationChannel(channel);
    }

    private void acquireWakeLock() {
        if (wakeLock != null && wakeLock.isHeld()) return;
        PowerManager pm = getSystemService(PowerManager.class);
        if (pm != null) {
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Radio80Hits::Playback");
            wakeLock.acquire(4 * 60 * 60 * 1000L);
        }
    }

    private void releaseWakeLock() {
        if (wakeLock != null && wakeLock.isHeld()) {
            try {
                wakeLock.release();
            } catch (Exception ignored) {
            }
        }
        wakeLock = null;
    }

    @Override
    public void onDestroy() {
        releaseWakeLock();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
