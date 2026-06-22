import {
  RewardedAd,
  RewardedAdEventType,
  AdEventType,
  TestIds,
} from 'react-native-google-mobile-ads';

const adUnitId = __DEV__
  ? TestIds.REWARDED
  : 'ca-app-pub-5415975767472598/8085429601';

class RewardedManager {
  private rewarded: RewardedAd | null = null;
  private loaded = false;

  load() {
    this.rewarded = RewardedAd.createForAdRequest(adUnitId);

    this.rewarded.addAdEventListener(RewardedAdEventType.LOADED, () => {
      this.loaded = true;
      console.log('Rewarded Loaded');
    });

    this.rewarded.addAdEventListener(AdEventType.CLOSED, () => {
      console.log('Rewarded Closed');

      this.loaded = false;

      // preload next ad automatically
      setTimeout(() => {
        this.load();
      }, 1000);
    });

    this.rewarded.load();
  }

  show(onReward: () => void) {
    if (!this.rewarded || !this.loaded) {
      console.log('Ad not ready');
      return;
    }

    const unsubscribe = this.rewarded.addAdEventListener(
      RewardedAdEventType.EARNED_REWARD,
      reward => {
        unsubscribe();
        onReward();
      },
    );

    this.rewarded.show();
  }

  isReady() {
    return this.loaded;
  }
}

export default new RewardedManager();
