<?php
/**
 * Customizer control for modular left sidebar.
 *
 * @package Maltose
 */

defined('ABSPATH') || exit;

if (!class_exists('WP_Customize_Control')) {
    return;
}

class MaltoseLeftSidebarControl extends WP_Customize_Control {

    public $type = 'maltose_left_sidebar';

    public function render_content() {
        $setting_id = self::OPTION_DEFAULT_SETTING;
        if (isset($this->settings['default']) && is_object($this->settings['default']) && isset($this->settings['default']->id)) {
            $setting_id = (string) $this->settings['default']->id;
        }
        ?>
        <label>
            <span class="customize-control-title"><?php echo esc_html($this->label); ?></span>
        </label>
        <?php if ($this->description) : ?>
            <span class="description customize-control-description"><?php echo wp_kses_post($this->description); ?></span>
        <?php endif; ?>
        <div class="maltose-sidebar-modules" data-setting-id="<?php echo esc_attr($setting_id); ?>"></div>
        <?php
    }

    const OPTION_DEFAULT_SETTING = 'maltose_left_sidebar';
}
