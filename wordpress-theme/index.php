<?php
/**
 * Minimal fallback template. The public front end is Astro; this template is
 * used by WordPress previews or if the headless front end is unavailable.
 */
get_header();

if (have_posts()) {
    while (have_posts()) {
        the_post();
        ?>
        <main id="primary" class="site-main">
            <article <?php post_class(); ?>>
                <h1><?php the_title(); ?></h1>
                <?php the_content(); ?>
            </article>
        </main>
        <?php
    }
} else {
    ?>
    <main id="primary" class="site-main">
        <p><?php esc_html_e('此主题只提供 WordPress 后端功能，前台由 Astro 提供。', 'maltose'); ?></p>
    </main>
    <?php
}

get_footer();
