<?php
declare(strict_types=1);
use Symfony\Component\DependencyInjection\Loader\Configurator\ContainerConfigurator;
use function Symfony\Component\DependencyInjection\Loader\Configurator\service;
return function(ContainerConfigurator $configurator): void {
    $configurator->services()->set(MauticPlugin\ApplyStopBundle\EventListener\StopSubscriber::class)
        ->args([service('doctrine.dbal.default_connection')])->tag('kernel.event_subscriber');
};
