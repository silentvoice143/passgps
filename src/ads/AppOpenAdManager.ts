import {
  AppOpenAd,
  AdEventType,
  TestIds,
} from 'react-native-google-mobile-ads';

const adUnitId = __DEV__
  ? TestIds.APP_OPEN
  : 'ca-app-pub-5415975767472598/7841887028';

class AppOpenAdManager {
  appOpenAd = AppOpenAd.createForAdRequest(adUnitId);

  load() {
    this.appOpenAd.load();
  }

  show() {
    this.appOpenAd.show();
  }

  register() {
    this.appOpenAd.addAdEventListener(AdEventType.LOADED, () => {
      this.show();
    });
  }
}

export default new AppOpenAdManager();
