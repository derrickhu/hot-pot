import { defaultWxPrivacyGate } from '@gp/publish-sdk';

/**
 * 微信隐私授权服务（极薄业务适配层）：
 * 统一委托给 @gp/publish-sdk 的 defaultWxPrivacyGate（共享单一 PrivacyAgreed 状态 + 25s 看门狗 + 并发合并）。
 */
export type PrivacyAuthStatus = 'agreed' | 'disagreed' | 'unsupported';

export interface PrivacyAuthResult {
  status: PrivacyAuthStatus;
  errMsg?: string;
}

class PrivacyAuthServiceClass {
  isAgreed(): boolean {
    return defaultWxPrivacyGate.isAgreed();
  }

  reset(): void {
    defaultWxPrivacyGate.resetForTest();
  }

  async request(interactive = true): Promise<PrivacyAuthResult> {
    if (defaultWxPrivacyGate.isAgreed()) {
      return { status: 'agreed' };
    }
    const ok = await defaultWxPrivacyGate.ensurePrivacy(interactive);
    if (ok) {
      return { status: 'agreed' };
    }
    return { status: 'disagreed', errMsg: 'privacy authorization declined' };
  }

  /**
   * 业务侧便捷封装：未同意 / 拒绝时用 toast 给出反馈并阻断后续动作；
   * 已同意或非微信宿主直接放行。
   */
  guard(onAgreed: () => void, disagreedTip = '需同意隐私协议后查看'): void {
    void this.request(true).then((result) => {
      if (result.status === 'disagreed') {
        const api = typeof wx !== 'undefined' ? wx : null;
        try {
          api?.showToast?.({ title: disagreedTip, icon: 'none' });
        } catch (error) {
          console.warn('[PrivacyAuth] toast failed', error);
        }
        return;
      }
      onAgreed();
    });
  }
}

export const PrivacyAuthService = new PrivacyAuthServiceClass();
