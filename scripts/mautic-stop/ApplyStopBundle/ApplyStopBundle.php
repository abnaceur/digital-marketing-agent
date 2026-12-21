<?php
declare(strict_types=1);
namespace MauticPlugin\ApplyStopBundle;
use Mautic\PluginBundle\Bundle\PluginBundleBase;
// Mautic 7.2's email-link validator uses these components absent from the base image.
if (!class_exists(\Symfony\Component\DomCrawler\Crawler::class)) {
    require_once __DIR__.'/runtime/vendor/autoload.php';
}
final class ApplyStopBundle extends PluginBundleBase {}
