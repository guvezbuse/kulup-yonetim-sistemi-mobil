import { cssInterop } from "nativewind";
import { KeyboardAwareScrollView as KeyboardAwareScrollViewBase } from "react-native-keyboard-controller";

// NativeWind, üçüncü taraf bileşenlerde className ifadesini kendiliğinden
// çözmez. cssInterop yeni bir bileşen döndürdüğü için dönen değer dışa aktarılır.
const KeyboardAwareScrollView = cssInterop(KeyboardAwareScrollViewBase, {
  className: "style",
});

/**
 * Odaklanan metin kutusunu klavyenin üstünde tutan kaydırılabilir alan.
 * Tüm form ekranlarında ScrollView yerine kullanılır.
 */
export default KeyboardAwareScrollView;
