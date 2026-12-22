package app.inkisle.studio

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.wifi.WifiManager
import android.os.Bundle
import android.system.Os
import android.view.View
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import java.net.Inet4Address
import java.net.NetworkInterface

class MainActivity : TauriActivity() {
  private var multicastLock: WifiManager.MulticastLock? = null

  private fun detectWifiIpv4(): String? {
    try {
      val cm = applicationContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
      if (cm != null) {
        val candidates = mutableListOf<android.net.Network>()
        cm.activeNetwork?.let { candidates.add(it) }
        @Suppress("DEPRECATION")
        cm.allNetworks.forEach { net ->
          if (!candidates.contains(net)) candidates.add(net)
        }
        for (net in candidates) {
          val caps = cm.getNetworkCapabilities(net) ?: continue
          if (!caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
            && !caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)
          ) {
            continue
          }
          val linkProps = cm.getLinkProperties(net) ?: continue
          for (linkAddr in linkProps.linkAddresses) {
            val addr = linkAddr.address
            if (addr is Inet4Address && !addr.isLoopbackAddress && !addr.isLinkLocalAddress) {
              return addr.hostAddress
            }
          }
        }
      }
    } catch (_: Exception) {
    }

    try {
      val ifaces = NetworkInterface.getNetworkInterfaces()
      while (ifaces != null && ifaces.hasMoreElements()) {
        val iface = ifaces.nextElement()
        val name = iface.name.lowercase()
        if (!iface.isUp || iface.isLoopback) continue
        if (!name.startsWith("wlan") && !name.startsWith("eth") && !name.startsWith("ap")) continue
        val addrs = iface.inetAddresses
        while (addrs.hasMoreElements()) {
          val addr = addrs.nextElement()
          if (addr is Inet4Address && !addr.isLoopbackAddress && !addr.isLinkLocalAddress) {
            return addr.hostAddress
          }
        }
      }
    } catch (_: Exception) {
    }
    return null
  }

  private fun syncWifiIpv4Env() {
    try {
      val ip = detectWifiIpv4()
      if (!ip.isNullOrBlank()) {
        Os.setenv("INKISLE_WIFI_IP", ip, true)
      }
    } catch (_: Exception) {
    }
  }

  private fun acquireMulticastLock() {
    try {
      if (multicastLock == null) {
        val wifi = applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
        multicastLock = wifi?.createMulticastLock("inkisle-lan-sync")?.apply {
          setReferenceCounted(false)
        }
      }
      if (multicastLock?.isHeld == false) {
        multicastLock?.acquire()
      }
    } catch (_: Exception) {
      // 忽略部分设备 Wi-Fi 服务不可用异常，仍可走 UDP/TCP 局域网发现或扫码直连
    }
  }

  private fun releaseMulticastLock() {
    try {
      if (multicastLock?.isHeld == true) {
        multicastLock?.release()
      }
    } catch (_: Exception) {
    }
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    syncWifiIpv4Env()
    super.onCreate(savedInstanceState)
    acquireMulticastLock()

    val rootView = findViewById<View>(android.R.id.content)
    ViewCompat.setOnApplyWindowInsetsListener(rootView) { view, windowInsets ->
      val insets = windowInsets.getInsets(
        WindowInsetsCompat.Type.systemBars()
          or WindowInsetsCompat.Type.displayCutout()
          or WindowInsetsCompat.Type.ime()
      )
      view.setPadding(insets.left, insets.top, insets.right, insets.bottom)
      WindowInsetsCompat.CONSUMED
    }
  }

  override fun onResume() {
    super.onResume()
    syncWifiIpv4Env()
    acquireMulticastLock()
  }

  override fun onDestroy() {
    releaseMulticastLock()
    super.onDestroy()
  }
}
