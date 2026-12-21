<?php
require '/var/www/html/vendor/autoload.php';
require '/tmp/ApplyStopBundle/EventListener/StopSubscriber.php';
$listener=new MauticPlugin\ApplyStopBundle\EventListener\StopSubscriber(Doctrine\DBAL\DriverManager::getConnection(['driver'=>'pdo_sqlite','memory'=>true]));
$event=new Mautic\EmailBundle\Event\ParseEmailEvent();
$event->setCriteriaRequest('EmailBundle','replies','UID 100:1000000100');
$event->setCriteriaRequest('EmailBundle','bounces','UNSEEN',true);
$listener->preserveReplyUnreadStatus($event);
if($event->getCriteriaRequests()['EmailBundle_replies']!=='UID 100:1000000100'||$event->getMarkAsSeenInstructions()['EmailBundle_replies']!==false||$event->getMarkAsSeenInstructions()['EmailBundle_bounces']!==true)throw new RuntimeException('Reply criteria or unread preservation failed');
$empty=new Mautic\EmailBundle\Event\ParseEmailEvent();$listener->preserveReplyUnreadStatus($empty);
if($empty->getCriteriaRequests()['EmailBundle_replies']!==Mautic\EmailBundle\MonitoredEmail\Mailbox::CRITERIA_UNSEEN)throw new RuntimeException('Fallback criteria failed');
echo "PASS: native reply UID range preserved, inbox unread status preserved, bounce processing unchanged.\n";
